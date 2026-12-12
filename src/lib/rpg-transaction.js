const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const database = require('./database');

const queues = new Map();
const META = '$moonveil';
const NO_WRITE = Symbol('unchanged transaction');

async function read(file) {
  let raw;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('Penyimpanan RPG tidak valid.');
  return data;
}

function publish(file, data, options) {
  return publishBytes(file, JSON.stringify(data), options);
}

async function publishBytes(file, bytes, { exclusive = false } = {}) {
  const temp = `${file}.${randomUUID()}.tmp`;
  const directory = await fs.open(path.dirname(file), 'r');
  let handle, created = false, published = false;
  try {
    handle = await fs.open(temp, 'wx', 0o600);
    created = true;
    await handle.writeFile(bytes, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (exclusive) {
      await fs.link(temp, file);
      published = true;
      await fs.unlink(temp);
    } else {
      await fs.rename(temp, file);
    }
    published = true;
    await directory.sync();
  } catch (error) {
    if (published) {
      // Rename happened. A blind rollback here could overwrite a committed operation.
      // Retry by the same receipt; do not report success if durability is uncertain.
      throw Object.assign(new Error('Status penyimpanan belum pasti; cek ulang transaksi.', { cause: error }), { code: 'COMMIT_UNCERTAIN' });
    }
    try {
      await handle?.close();
      if (created) await fs.unlink(temp);
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Transaksi gagal dan berkas draft tidak bisa dibersihkan.');
    }
    throw error;
  } finally {
    await directory.close();
  }
}

function transactionId(msg, operation) {
  const { remoteJid, participant, id } = msg?.key || {};
  if (!remoteJid || !id) return null;
  return JSON.stringify([operation, remoteJid, participant || '', id]);
}

async function atomic(dbName, _jids, txId, fn) {
  const file = path.resolve(database.getFilePath(dbName));
  const previous = queues.get(file) || Promise.resolve();
  const run = previous.then(async () => {
    // Baseline JSON is parsed anew; nothing touches the live file before rename.
    const state = await read(file);
    const key = txId ? createHash('sha256').update(String(txId)).digest('hex') : null;
    const receipt = key && state[META]?.receipts?.[key];
    if (receipt) return receipt.result;
    const result = await fn(state);
    if (result?.[NO_WRITE]) return result.value;
    if (key) ((state[META] ||= {}).receipts ||= {})[key] = { result };
    await publish(file, state);
    database.invalidate(dbName);
    return result;
  });
  const tail = run.then(() => {}, () => {});
  queues.set(file, tail);
  try {
    return await run;
  } finally {
    if (queues.get(file) === tail) queues.delete(file);
  }
}

function unchanged(value) { return { [NO_WRITE]: true, value }; }

async function backup(file, snapshot) {
  try { await publish(`${file}.pre-v1.bak`, snapshot, { exclusive: true }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
}

module.exports = { atomic, read, publish, publishBytes, transactionId, unchanged, backup, META };
