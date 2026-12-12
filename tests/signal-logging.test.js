const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_CONNECTION_CONFIG } = require('@whiskeysockets/baileys');
// The 6.x guard stays covered with the original Signal implementation, test-only.
const { SessionRecord, SessionCipher } = require('libsignal-node-6');
const { startBot, installSignalLogGuard } = require('../index');

const secret = 'fixture-private-ratchet';

test('session rotation does not print private ratchet material; unrelated warnings still log', () => {
  const lines = [];
  const saved = { info: console.info, warn: console.warn, error: console.error };
  try {
    for (const level of Object.keys(saved)) console[level] = (...args) => lines.push(args);
    installSignalLogGuard();
    const wrapped = console.info;
    installSignalLogGuard();
    assert.equal(console.info, wrapped);
    const record = new SessionRecord();
    const session = { indexInfo: { closed: -1, baseKey: Buffer.from('fixture') }, currentRatchet: { privKey: secret } };
    record.closeSession(session);
    record.closeSession(session);
    record.openSession(session);
    console.warn('group sync failed', 'Timed Out');
    assert.equal(session.indexInfo.closed, -1);
    assert.deepEqual(lines.find(line => line[0] === 'Closing session'), ['Closing session']);
    // Keep probing the legacy log shape that carries the full session object.
    console.info('Closing session:', session);
    assert.deepEqual(lines.at(-1), ['Closing session:']);
    assert.doesNotMatch(JSON.stringify(lines), new RegExp(secret));
    assert.ok(lines.some(line => line[0] === 'group sync failed' && line[1] === 'Timed Out'));
  } finally { Object.assign(console, saved); }
});

test('a failed decrypt keeps its final error without logging all failed session candidates', async () => {
  const errors = [];
  const saved = { error: console.error, info: console.info, warn: console.warn };
  try {
    console.error = (...args) => errors.push(args);
    installSignalLogGuard();
    const fakeCipher = { doDecryptWhisperMessage: async () => { throw new Error('Bad MAC'); } };
    await assert.rejects(SessionCipher.prototype.decryptWithSessions.call(fakeCipher, Buffer.from('fixture'), [{}, {}, {}]), /No matching sessions found for message/);
    assert.equal(errors.length, 1);
    assert.match(errors[0][0], /Failed to decrypt message/);
  } finally { Object.assign(console, saved); }
});

test('linked startup skips optional prefetch; first pairing keeps it enabled', async t => {
  const events = new Map();
  const settings = [];
  const previousMode = process.env.PAIRING_MODE;
  t.after(() => {
    if (previousMode === undefined) delete process.env.PAIRING_MODE;
    else process.env.PAIRING_MODE = previousMode;
  });
  process.env.PAIRING_MODE = 'qr';
  const tty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
  t.after(() => {
    if (tty) Object.defineProperty(process.stdout, 'isTTY', tty);
    else delete process.stdout.isTTY;
  });
  for (const creds of [{ registered: true }, {}]) {
    await startBot({
      auth: async () => ({ state: { creds }, saveCreds: async () => {} }),
      versionFor: async () => ({ version: [2, 3000, 1] }),
      socket: options => {
        settings.push(({ ...DEFAULT_CONNECTION_CONFIG, ...options }).fireInitQueries);
        return { ev: { on: (name, handler) => events.set(name, handler) } };
      }
    });
  }
  assert.deepEqual(settings, [false, true]);
  assert.ok(events.has('messages.upsert'));
});
