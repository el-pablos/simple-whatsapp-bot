const fs = require('node:fs/promises');
const path = require('node:path');
const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');
const { publishBytes } = require('./rpg-transaction');
const { privateJid } = require('./permissions');

const problem = code => Object.assign(new Error(code), { code });
const phone = jid => /^([1-9][0-9]{7,14})@s\.whatsapp\.net$/.test(jid || '');
const linked = creds => creds?.registered === true || Boolean(creds?.account?.accountSignature?.length && creds.account.deviceSignature?.length);
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const pair = v => v?.public instanceof Uint8Array && v.public.length === 32 && v.private instanceof Uint8Array && v.private.length === 32;
async function openTenantAuth(dir, phoneJid, allowPairing, persist = (write, ...args) => write(...args)) {
  if (!phone(phoneJid)) throw problem('IDENTITY_REQUIRED');
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'auth.json');
  let current;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o077) || stat.uid !== process.getuid()) throw problem('INVALID_AUTH');
    current = JSON.parse(await fs.readFile(file, 'utf8'), BufferJSON.reviver);
  } catch (error) {
    if (error.code !== 'ENOENT') throw problem('INVALID_AUTH');
  }
  if (current !== undefined && (!record(current) || current.version !== 1 || !record(current.keys) ||
      !linked(current.creds) || !pair(current.creds.noiseKey) || !pair(current.creds.signedIdentityKey) ||
      !pair(current.creds.signedPreKey?.keyPair) || !Number.isSafeInteger(current.creds.registrationId) ||
      typeof current.creds.advSecretKey !== 'string' || privateJid(current.creds.me?.id) !== phoneJid ||
      typeof current.detached !== 'boolean')) throw problem('INVALID_AUTH');
  if ((!current || current.detached) && !allowPairing) throw problem('PAIRING_REQUIRED');
  const { creds, keys } = current && !current.detached ? current : { creds: initAuthCreds(), keys: {} };
  const storageKey = (type, id) => JSON.stringify([type, id]);
  let saving = Promise.resolve();
  function save(detached = false) {
    if (!linked(creds)) return saving;
    if (privateJid(creds.me?.id) !== phoneJid) return Promise.reject(problem('WRONG_ACCOUNT'));
    // Preserve Baileys' short-lived in-memory pairing secret for its own handshake.
    // Exclude it completely from the immutable disk snapshot.
    const { pairingCode, ...durable } = creds;
    const bytes = JSON.stringify({ version: 1, creds: durable, keys, detached }, BufferJSON.replacer);
    saving = saving.then(() => persist(publishBytes, file, bytes)).catch(error => { throw problem(error.code === 'WRONG_ACCOUNT' ? error.code : 'AUTH_SAVE'); });
    return saving;
  }
  return { save, state: { creds, keys: {
    async get(type, ids) {
      return Object.fromEntries(ids.flatMap(id => {
        const item = keys[storageKey(type, id)];
        return item ? [[id, type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(item) : item]] : [];
      }));
    },
    async set(data) {
      for (const [type, updates] of Object.entries(data)) for (const [id, value] of Object.entries(updates)) {
        if (value) keys[storageKey(type, id)] = value;
        else delete keys[storageKey(type, id)];
      }
      await save();
    }
  } } };
}

module.exports = { openTenantAuth, linked, phone, problem };
