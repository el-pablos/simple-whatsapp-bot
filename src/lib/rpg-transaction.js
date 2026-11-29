// Moonveil RPG — Transaction engine terpusat.
// Locking, rollback, idempotency, atomic persistence untuk semua mutasi ekonomi.

const database = require('./database');

const locks = new Map(); // jid → boolean
const pendingTx = new Map(); // txId → { jids, fn, status }

function acquireLock(jids) {
  const sorted = [...new Set(jids)].sort();
  for (const jid of sorted) {
    if (locks.get(jid)) return false;
  }
  for (const jid of sorted) {
    locks.set(jid, true);
  }
  return true;
}

function releaseLock(jids) {
  for (const jid of [...new Set(jids)]) {
    locks.delete(jid);
  }
}

// Atomic transaction: load → mutate → save dalam satu operasi.
// Jika fn throw, data gak tersimpan (rollback implisit).
// txId untuk idempotency: txId yang sama gak dijalankan dua kali.
async function atomic(dbName, jids, txId, fn) {
  if (txId && pendingTx.has(txId)) {
    return pendingTx.get(txId).result;
  }

  // Acquire locks (retry up to 50ms)
  let locked = false;
  for (let i = 0; i < 50; i++) {
    locked = acquireLock(jids);
    if (locked) break;
    await new Promise(r => setTimeout(r, 1));
  }
  if (!locked) {
    throw new Error('Gagal mengunci resource, coba lagi.');
  }

  try {
    const rawData = await database.load(dbName);
    // Deep clone supaya mutasi fn gak bocor ke cache database
    const data = JSON.parse(JSON.stringify(rawData));
    const snapshot = JSON.parse(JSON.stringify(data)); // backup for rollback
    const result = fn(data);
    await database.save(dbName, data);
    if (txId) pendingTx.set(txId, { result, status: 'done' });
    return result;
  } catch (error) {
    // Rollback: save snapshot (data yang belum dimutasi)
    try {
      await database.save(dbName, snapshot);
    } catch (e) { /* ignore rollback failure */ }
    throw error;
  } finally {
    releaseLock(jids);
  }
}

// Validator numerik ketat.
function validateAmount(input, min = 1, max = 1000000) {
  if (typeof input === 'string') {
    // Tolak string campuran, desimal, huruf
    if (!/^\d+$/.test(input.trim())) return null;
    input = Number(input);
  }
  if (typeof input !== 'number') return null;
  if (!Number.isFinite(input)) return null; // tolak NaN, Infinity
  if (!Number.isInteger(input)) return null; // tolak desimal
  if (input < min || input > max) return null;
  if (!Number.isSafeInteger(input)) return null; // tolak overflow
  return input;
}

// Migrasi schema pemain lama: tambah field baru tanpa hapus data lama.
function migratePlayer(player) {
  if (!player) return null;
  const defaults = {
    bank: 0,
    stealOptIn: false,
    equipment: {},
    pet: null,
    stats: { gather: 0, craft: 0, quest: 0, steal: 0, heal: 0, trade: 0 },
    wins: 0, losses: 0, draws: 0, streak: 0,
    achievements: [],
    rank: 'Novice'
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (player[key] === undefined) player[key] = value;
  }
  if (!player.cooldowns) player.cooldowns = {};
  if (!player.inventory) player.inventory = {};
  return player;
}

// Rank berdasarkan level.
function getRank(level) {
  if (level >= 50) return 'Legend';
  if (level >= 30) return 'Master';
  if (level >= 20) return 'Expert';
  if (level >= 10) return 'Adept';
  if (level >= 5) return 'Apprentice';
  return 'Novice';
}

module.exports = { atomic, validateAmount, migratePlayer, getRank, acquireLock, releaseLock };
