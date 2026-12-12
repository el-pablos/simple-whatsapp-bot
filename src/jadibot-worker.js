const baileys = require('@whiskeysockets/baileys');
const { privateJid } = require('./lib/permissions');
const { createPairingHandler } = require('./lib/pairing');
const { openTenantAuth, linked, problem } = require('./lib/jadibot-auth');

const quiet = { level: 'silent', child() { return this; } };
for (const method of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) quiet[method] = () => {};
const DAY = 86400000;
const knownReasons = new Set(['PAIRING_REQUIRED', 'INVALID_AUTH', 'WRONG_ACCOUNT', 'AUTH_SAVE', 'IDENTITY_REQUIRED']);
const safeReason = (error, fallback) => knownReasons.has(error?.code) ? error.code : fallback;

async function runWorker({ dir, phoneJid, allowPairing }, {
  socket = baileys.makeWASocket,
  version = async () => (await baileys.fetchLatestBaileysVersion()).version,
  initialize, signal, persist, clock = Date.now
}) {
  const auth = await openTenantAuth(dir, phoneJid, allowPairing, persist);
  const protocol = await version();
  let current, runtime, ending = false, phase = 'connecting', restarted = false, expiryTimer, expiresAt;
  function disconnect() {
    const active = current;
    current = null;
    clearTimeout(expiryTimer);
    try { active?.end(); } catch { /* The remote socket is already closed. */ }
  }
  async function stop() {
    if (!ending) { ending = true; disconnect(); }
    await runtime?.stop?.();
    runtime = null;
  }
  async function finish(type, reason) {
    if (ending) return;
    try { await stop(); } finally { signal({ type, reason }); }
  }
  function connect() {
    if (ending) return;
    phase = 'connecting';
    const options = !linked(auth.state.creds) && allowPairing ? { mode: 'code', phone: phoneJid.split('@')[0] } : null;
    const sock = current = socket({
      version: protocol, auth: auth.state, logger: quiet,
      browser: ['Windows', 'Chrome', '131.0.0'], syncFullHistory: false,
      connectTimeoutMs: 20000, defaultQueryTimeoutMs: 12000,
      fireInitQueries: Boolean(options), markOnlineOnConnect: false
    });
    const pair = createPairingHandler({ options, requestCode: number => sock.requestPairingCode(number),
      showCode: code => { if (!ending && current === sock) signal({ type: 'code', code }); } });
    const valid = () => !ending && current === sock;
    sock.ev.on('creds.update', () => {
      if (valid() && linked(auth.state.creds)) return auth.save().catch(error => finish('failed', safeReason(error, 'AUTH_SAVE')));
    });
    sock.ev.on('connection.update', async update => {
      if (!valid()) return;
      try {
        const pending = pair(update);
        if (!update.connection || update.connection === 'connecting') { await pending; return; }
        if (update.connection === 'close') {
          const code = update.lastDisconnect?.error?.output?.statusCode;
          disconnect();
          if (runtime) { await runtime.stop?.(); runtime = null; }
          if (ending) return;
          if (code === baileys.DisconnectReason.restartRequired && !restarted && linked(auth.state.creds)) {
            restarted = true;
            await auth.save();
            connect();
          } else if (code === baileys.DisconnectReason.loggedOut && linked(auth.state.creds)) {
            await auth.save(true);
            await finish('closed', 'LOGGED_OUT');
          } else {
            const retryable = [408, 428, 503].includes(code) && linked(auth.state.creds);
            await finish('closed', retryable ? 'CONNECTION_LOST' : code === 440 ? 'SESSION_CONFLICT' : 'PAIRING_REQUIRED');
          }
          return;
        }
        if (update.connection !== 'open' || phase !== 'connecting') return;
        if (!linked(auth.state.creds)) throw problem('PAIRING_REQUIRED');
        if (privateJid(sock.user?.id) !== phoneJid) throw problem('WRONG_ACCOUNT');
        phase = 'initializing';
        await auth.save();
        if (!valid()) return;
        const prepared = await initialize(sock, () => phase === 'enabled' && valid() && clock() < expiresAt);
        if (!valid()) { await prepared?.stop?.(); return; }
        runtime = prepared || {};
        phase = 'ready';
        signal({ type: 'ready', phoneJid });
      } catch (error) { await finish('failed', safeReason(error, 'CONNECTION_FAILED')); }
    });
  }
  connect();
  async function control(message) {
    if (message?.type === 'stop') return stop();
    if (!current || ending) return;
    if (message?.type === 'serve' && phase === 'ready') {
      phase = 'prepared';
      signal({ type: 'serving' });
    } else if (message?.type === 'enable' && phase === 'prepared') {
      const remaining = message.expiresAt - clock();
      if (!Number.isSafeInteger(message.expiresAt) || remaining <= 0 || remaining > 30 * DAY) return finish('closed', 'EXPIRED');
      expiresAt = message.expiresAt;
      phase = 'enabled';
      await runtime?.enable?.();
      if (ending || !current || phase !== 'enabled') return;
      const wait = () => {
        const left = expiresAt - clock();
        if (left <= 0) { void finish('closed', 'EXPIRED'); return; }
        expiryTimer = setTimeout(wait, Math.min(left, 60000));
      };
      wait();
      if (!ending) signal({ type: 'enabled' });
    }
  }
  return { stop, control };
}

// Only the jailed executable invokes this; importing the worker never opens a socket.
function runChild(deps = {}) {
  if (typeof process.send !== 'function' || process.env.MOONVEIL_TENANT !== '1' || process.getuid() === 0) process.exit(64);
  process.umask(0o077);
  process.chdir('/state');
  let worker, generation, closing = false;
  const exit = async () => {
    if (closing) return;
    closing = true;
    const cap = setTimeout(() => process.exit(0), 3000);
    cap.unref();
    try { await worker?.stop(); } finally { process.exit(0); }
  };
  function signal(event) {
    if (!process.connected || closing) return;
    const terminal = ['closed', 'failed'].includes(event.type);
    process.send({ ...event, generation }, error => { if (terminal || error) void exit(); });
  }
  process.once('disconnect', exit);
  process.once('SIGTERM', exit);
  process.once('SIGINT', exit);
  process.on('unhandledRejection', () => { signal({ type: 'failed', reason: 'WORKER_FAILED' }); });
  process.on('uncaughtException', () => { signal({ type: 'failed', reason: 'WORKER_FAILED' }); });
  process.on('message', async message => {
    if (closing) return;
    try {
      if (!generation && message?.type === 'start' && /^[a-f0-9]{32}$/.test(message.generation)) {
        generation = message.generation;
        const initialize = (...args) => require('../index').initializeTenant(...args);
        worker = await runWorker({ dir: '/state/auth', phoneJid: message.phoneJid, allowPairing: message.allowPairing === true }, { ...deps, initialize, signal });
      } else if (generation && message?.generation === generation) {
        if (message.type === 'stop') await exit();
        else await worker?.control(message);
      }
    } catch (error) { signal({ type: 'failed', reason: safeReason(error, 'WORKER_FAILED') }); }
  });
}
if (require.main === module) runChild();
module.exports = { runWorker, runChild };
