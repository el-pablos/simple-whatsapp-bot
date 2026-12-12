// Installed only in a synthetic jail in tests. No WhatsApp transport is opened.
const fs = require('node:fs/promises');
const { EventEmitter } = require('node:events');
const { runChild } = require('../../src/jadibot-worker-core');
const forbidden = async (read, name) => {
  try { await read(name); return false; } catch (error) { return ['EACCES', 'ENOENT', 'EROFS'].includes(error.code); }
};
let held = false, deferred;
const emit = process.emit;
process.emit = function (event, msg, ...args) {
  if (event !== 'message') return emit.call(this, event, msg, ...args);
  if (msg?.type === 'fixture-hold-enable') { held = true; return true; }
  if (msg?.type === 'fixture-release-enable') {
    held = false;
    if (deferred) { emit.call(this, event, ...deferred); deferred = null; }
    return true;
  }
  if (held && msg?.type === 'enable') { deferred = [msg, ...args]; return true; }
  return emit.call(this, event, msg, ...args);
};
runChild({
  version: async () => [2, 3000, 1],
  socket(options) {
    const credentials = options.auth.creds;
    const ev = new EventEmitter();
    const writes = [];
    const sock = { ev, writes, ws: { isOpen: true },
      get user() { return credentials.me; },
      requestPairingCode: async number => {
        Object.assign(credentials, { pairingCode: 'TESTPAIR', me: { id: `${number}@s.whatsapp.net` } });
        ev.emit('creds.update');
        return 'TESTPAIR';
      },
      async sendMessage(jid, payload) { writes.push({ jid, text: payload.text }); },
      async groupMetadata(id) { return { id, participants: [] }; }, end() {} };
    process.on('message', async m => {
      if (m?.type === 'fixture-link') {
        credentials.me = { id: m.phoneJid };
        credentials.registered = true;
        ev.emit('creds.update');
        ev.emit('connection.update', m.restart ? { connection: 'close', lastDisconnect: { error: { output: { statusCode: 515 } } } } : { connection: 'open' });
      }
      if (m?.type === 'fixture-check' && credentials.registered && !m.oldSocket) {
        const database = require('../../src/lib/database');
        const config = require('../../config');
        const media = require('../../src/lib/autoresponder');
        const tmp = await fs.mkdtemp('/state/tmp/probe-');
        const token = await media.saveMedia(Buffer.from(m.value), 'image');
        database.save('schedules', { fixture: m.value });
        await database.flush();
        const f = await media.readMedia(token);
        for (const command of ['.acc MV-SW-000000000001', '.broadcast test', '.sewaadd 120363000000000001@g.us 7', '.jadibot', '.help acc', '.ping']) {
          ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '12025550100@s.whatsapp.net', id: command }, message: { conversation: command } }] });
        }
        ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '12025550100@s.whatsapp.net', id: 'self', fromMe: true }, message: { conversation: '.ping' } }] });
        await new Promise(resolve => setTimeout(resolve, 150));
        process.send({ type: 'fixture-report', report: {
          isolation: await Promise.all(m.paths.map(file => forbidden(fs.readFile, file))),
          immutable: await forbidden(file => fs.writeFile(file, 'do not write'), '/app/config.js'),
          leased: process.pid === 1, tenant: config.tenant, envClean: !process.env.RENTAL_GOPAY && !config.rental.accounts.some(a => a.number),
          uid: process.getuid(), dataPath: database.basePath, media: String(f.buffer), tmp: tmp.startsWith('/state/tmp/'),
          reports: writes.map(x => x.text),
        } });
      }
    });
    setImmediate(() => ev.emit('connection.update', credentials.registered ? { connection: 'open' } : { qr: 'FIXTURE-QR' }));
    return sock;
  }
});
