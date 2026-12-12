const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const baileys = require('@whiskeysockets/baileys');
const signal = require('libsignal');
const { SessionBuilder, SessionCipher, SessionRecord, ProtocolAddress } = require('libsignal-node-6');
const { actor } = require('../src/lib/rental-chat');
const { installSignalLogGuard } = require('../src/lib/signal-log-guard');

const alice = '12025550121', bob = '12025550122';

test('Baileys 7 decoder supplies the actual DM and group PN/LID routing shape', () => {
  function decode(attrs) {
    return baileys.decodeMessageNode({ tag: 'message', attrs: { id: 'fixture', t: '1', ...attrs } }, `${bob}:3@s.whatsapp.net`, '999@lid').fullMessage.key;
  }
  const dm = decode({ from: '444:2@lid', sender_pn: `${alice}@s.whatsapp.net` });
  assert.equal(dm.remoteJidAlt, `${alice}@s.whatsapp.net`);
  assert.deepEqual(actor(dm), { jid: '444@lid', buyerIds: ['444@lid', `${alice}@s.whatsapp.net`], phoneJid: `${alice}@s.whatsapp.net`, group: false });
  const group = decode({ from: '120363000000000043@g.us', participant: `${alice}:2@s.whatsapp.net`, participant_lid: '444@lid' });
  assert.equal(group.participantAlt, '444@lid');
  assert.deepEqual(actor(group), { jid: `${alice}@s.whatsapp.net`, buyerIds: [`${alice}@s.whatsapp.net`, '444@lid'], phoneJid: `${alice}@s.whatsapp.net`, group: true });
  assert.equal(actor({ ...group, participantAlt: `${bob}@s.whatsapp.net` }), null);
  assert.equal(actor(decode({ from: `${bob}:4@s.whatsapp.net` })), null);
});

test('synthetic 6.x auth reads in 7.x, preserves post-snapshot writes and refuses corrupt creds', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mv-auth-migrate-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'creds.json');
  const creds = { ...baileys.initAuthCreds(), registered: true, me: { id: `${alice}:1@s.whatsapp.net` } };
  delete creds.pairingCode;
  const legacy = (key, value) => Buffer.isBuffer(value) || value?.type === 'Buffer' || value instanceof Uint8Array
    ? { type: 'Buffer', data: Buffer.from(value.data || value).toString('base64') } : value;
  await fs.writeFile(file, JSON.stringify(creds, legacy), { mode: 0o600 });
  const a = await baileys.useMultiFileAuthState(dir);
  assert.equal(a.state.creds.me.id, creds.me.id);
  assert.deepEqual(a.state.creds.noiseKey, { private: Buffer.from(creds.noiseKey.private), public: Buffer.from(creds.noiseKey.public) });
  a.state.creds.accountSyncCounter = 7;
  await a.saveCreds();
  const b = await baileys.useMultiFileAuthState(dir);
  assert.equal(b.state.creds.accountSyncCounter, 7);
  assert.equal(b.state.creds.registered, true);
  const unbacked = path.join(dir, 'corrupt');
  await fs.mkdir(unbacked);
  await fs.writeFile(path.join(unbacked, 'creds.json'), '{');
  await assert.rejects(baileys.useMultiFileAuthState(unbacked), { name: 'AuthFileCorruptError' });
});

test('Signal continues cryptographic sessions from 6.x to 7.x and back without logging private state', async t => {
  const trace = [];
  for (const level of ['info', 'warn', 'error', 'log']) t.mock.method(console, level, (...args) => trace.push(args));
  installSignalLogGuard();
  const logger = { info(...args) { trace.push(args); }, warn(...args) { trace.push(args); } };
  function party(name, peer) {
    const identity = signal.generateIdentityKeyPair(), registrationId = signal.generateRegistrationId();
    const signed = signal.generateSignedPreKey(identity, 1);
    const peer6 = new ProtocolAddress(peer, 1), peer7 = signal.createAddress(peer, 1);
    let row, peerIdentity, commits = 0;
    const pair6 = key => ({ pubKey: Buffer.from(key.public), privKey: Buffer.from(key.private) });
    const bundle = { registrationId, identityKey: Buffer.from(identity.public),
      signedPreKey: { keyId: signed.keyId, publicKey: Buffer.from(signed.keyPair.public), signature: Buffer.from(signed.signature) } };
    const legacy = {
      getOurIdentity: () => pair6(identity), getOurRegistrationId: () => registrationId, isTrustedIdentity: () => true,
      loadSession: () => row && SessionRecord.deserialize(structuredClone(row)),
      storeSession: (_, session) => { row = session.serialize(); }, loadSignedPreKey: () => pair6(signed.keyPair)
    };
    const store = { getLocalIdentity: () => ({ identityKeyPair: identity, registrationId }),
      loadSession: () => row, loadIdentity: () => peerIdentity, loadPreKey: () => null,
      loadSignedPreKey: id => id === signed.keyId ? signed : null,
      commit(writes) {
        commits++;
        if (writes.sessions) row = writes.sessions[peer7.name + '.1'];
        if (writes.identities) peerIdentity = writes.identities[peer7.name + '.1'];
      }
    };
    return { name, bundle, peer7, legacy, store, cipher: new SessionCipher(legacy, peer6),
      builder: new SessionBuilder(legacy, peer6), row: () => structuredClone(row), commits: () => commits };
  }
  const a = party(alice, bob), b = party(bob, alice);
  await a.builder.initOutgoing(b.bundle);
  const first = await a.cipher.encrypt(Buffer.from('legacy sender'));
  assert.equal(first.type, 3);
  const body = await signal.decrypt(b.store, b.peer7, { type: 'pkmsg', ciphertext: first.body }, { logger });
  assert.equal(Buffer.from(body).toString(), 'legacy sender');
  const next = await signal.encrypt(b.store, b.peer7, Buffer.from('new sender'), { logger });
  assert.equal(next.type, 'msg');
  const decrypted = await a.cipher.decryptWhisperMessage(Buffer.from(next.ciphertext));
  assert.equal(Buffer.from(decrypted).toString(), 'new sender');
  const newest = await a.cipher.encrypt(Buffer.from('after snapshot'));
  assert.equal(newest.type, 1);
  assert.equal(Buffer.from(await signal.decrypt(b.store, b.peer7, { type: 'msg', ciphertext: newest.body }, { logger })).toString(), 'after snapshot');
  assert.ok(SessionRecord.deserialize(b.row()).haveOpenSession());
  const before = b.row(), count = b.commits();
  await assert.rejects(signal.decrypt(b.store, b.peer7, { type: 'msg', ciphertext: newest.body }, { logger }), { code: 'DUPLICATE_MESSAGE' });
  assert.equal(b.commits(), count);
  assert.deepEqual(b.row(), before);
  for (const row of [a.row(), b.row()]) for (const s of Object.values(row._sessions)) {
    assert.ok(s.currentRatchet.ephemeralKeyPair.privKey);
    assert.ok(!JSON.stringify(trace).includes(s.currentRatchet.ephemeralKeyPair.privKey));
  }
});
