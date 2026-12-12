const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');

const phone = '12025550121@s.whatsapp.net';
const marker = 'FAKECODE';
const close = statusCode => ({ connection: 'close', lastDisconnect: { error: { output: { statusCode } } } });
async function fake(t, { failSave = false } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mv-worker-'));
  const file = path.join(dir, 'auth.json');
  const modulePath = path.join(__dirname, '../src/jadibot-worker.js');
  assert.ok(require('node:fs').existsSync(modulePath), 'worker JadiBot belum ada');
  const { runWorker } = require(modulePath);
  const signals = [], sockets = [];
  let initialized = 0;
  const worker = await runWorker({ dir, phoneJid: phone, allowPairing: true }, {
    socket(options) {
      const listeners = new Map();
      const sock = { options, ev: { on: (event, fn) => listeners.set(event, fn) }, codes: [], ended: false,
        get user() { return options.auth.creds.me; },
        requestPairingCode: async number => {
          sock.codes.push(number);
          await sock.emit('creds.update', { me: { id: `${number}@s.whatsapp.net` }, pairingCode: marker });
          return marker;
        },
        async emit(event, value) {
          if (event === 'creds.update') Object.assign(options.auth.creds, value);
          return listeners.get(event)?.(value);
        }, end() { sock.ended = true; }
      };
      sockets.push(sock);
      return sock;
    }, version: async () => [2, 3000, 1],
    async initialize() { initialized++; return async () => {}; },
    signal: e => signals.push(e),
    async persist(publish, ...args) { if (failSave) throw Error('test disk write failed'); return publish(...args); }
  });
  t.after(async () => { await worker.stop(); await fs.rm(dir, { recursive: true, force: true }); });
  return { dir, file, signals, sockets, get initialized() { return initialized; }, worker };
}
const signalNames = h => h.signals.map(e => e.type);
const stored = async f => JSON.parse(await fs.readFile(f.file, 'utf8'), BufferJSON.reviver);

test('first registration-ready QR requests once; provisional me/open never persists or marks ready', async t => {
  const f = await fake(t), s = f.sockets[0];
  await s.emit('connection.update', { connection: 'connecting' });
  assert.deepEqual(s.codes, []);
  await Promise.all([s.emit('connection.update', { qr: 'not-printed' }), s.emit('connection.update', { qr: 'again' })]);
  assert.deepEqual(s.codes, ['12025550121']);
  assert.deepEqual(signalNames(f), ['code']);
  await assert.rejects(fs.stat(f.file), { code: 'ENOENT' });
  await s.emit('connection.update', { connection: 'open' });
  assert.equal(f.initialized, 0);
  assert.deepEqual(signalNames(f), ['code', 'failed']);
});

test('515 persists authentic creds and reopens under one worker before ready; duplicate open is inert', async t => {
  const f = await fake(t), first = f.sockets[0];
  await first.emit('connection.update', { qr: 'never-printed' });
  await first.emit('creds.update', { registered: true, me: { id: '12025550121:42@s.whatsapp.net' } });
  await first.emit('connection.update', close(515));
  assert.equal(f.sockets.length, 2);
  assert.equal(f.initialized, 0);
  assert.equal((await stored(f)).creds.registered, true);
  assert.doesNotMatch(await fs.readFile(f.file, 'utf8'), /FAKECODE|pairingCode/);
  await first.emit('connection.update', { connection: 'open' });
  const second = f.sockets[1];
  await second.emit('connection.update', { connection: 'open' });
  await second.emit('connection.update', { connection: 'open' });
  assert.equal(f.initialized, 1);
  assert.deepEqual(signalNames(f), ['code', 'ready']);
  assert.equal(f.signals.at(-1).phoneJid, phone);
});

test('disk save failure on link/open prevents ready and second socket', async t => {
  const f = await fake(t, { failSave: true });
  const s = f.sockets[0];
  await s.emit('connection.update', { qr: 'not-printed' });
  await s.emit('creds.update', { registered: true, me: { id: phone } });
  await s.emit('connection.update', close(515));
  await s.emit('connection.update', { connection: 'open' });
  assert.equal(f.sockets.length, 1);
  assert.equal(f.initialized, 0);
  assert.deepEqual(signalNames(f), ['code', 'failed']);
  assert.equal(f.signals.at(-1).reason, 'AUTH_SAVE');
  await assert.rejects(fs.stat(f.file), { code: 'ENOENT' });
});

test('another authenticated account does not write local creds or become ready', async t => {
  const f = await fake(t);
  const s = f.sockets[0];
  await s.emit('creds.update', { registered: true, me: { id: '12025550122@s.whatsapp.net' } });
  await s.emit('connection.update', { connection: 'open' });
  assert.equal(f.initialized, 0);
  assert.deepEqual(signalNames(f), ['failed']);
  assert.equal(f.signals[0].reason, 'WRONG_ACCOUNT');
  await assert.rejects(fs.stat(f.file), { code: 'ENOENT' });
});

test('corrupt auth fails closed, and logout leaves a durable hold requiring buyer re-link', async t => {
  const f = await fake(t);
  const s = f.sockets[0];
  await s.emit('creds.update', { registered: true, me: { id: phone } });
  await s.emit('connection.update', { connection: 'open' });
  await s.emit('connection.update', close(401));
  assert.equal((await stored(f)).detached, true);
  assert.deepEqual(signalNames(f), ['ready', 'closed']);
  const { runWorker } = require('../src/jadibot-worker');
  let attempted = false;
  const deps = { socket: () => { attempted = true; }, signal: () => {} };
  await assert.rejects(runWorker({ dir: f.dir, phoneJid: phone, allowPairing: false }, deps), { code: 'PAIRING_REQUIRED' });
  assert.equal(attempted, false);
  await fs.writeFile(f.file, JSON.stringify({ creds: { ...initAuthCreds(), registered: true, me: { id: phone } }, keys: [] }, BufferJSON.replacer));
  const corrupted = await fs.readFile(f.file);
  await assert.rejects(runWorker({ dir: f.dir, phoneJid: phone, allowPairing: true }, deps), { code: 'INVALID_AUTH' });
  assert.deepEqual(await fs.readFile(f.file), corrupted);
  assert.equal(attempted, false);
});
