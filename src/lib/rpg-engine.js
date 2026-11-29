// Moonveil World — RPG engine persisten.
// Semua data pemain disimpan per JID di rpg-users.json, grup-independent.
// Mata uang: Mooncoin (MC). Terpisah dari poin chat/game.

const database = require('./database');
const config = require('../../config');

const MS_PER_HOUR = 3600000;
const MS_PER_DAY = 86400000;

// Cooldown tiap aksi (dalam jam).
const COOLDOWNS = {
  nebang: 1, mulung: 1, mining: 2, mancing: 1, berburu: 2,
  adventure: 4, dungeon: 6, kerja: 4, maling: 6, daily: 24,
  hourly: 1, weekly: 168, heal: 1
};

// Resource yang bisa di-gather + harganya jual.
const RESOURCES = {
  // Hasil tebang pohon
  kayu: { sell: 50, icon: '🪵' },
  // Hasil mulung
  sampah: { sell: 10, icon: '🗑️' },
  besi: { sell: 30, icon: '⚙️' },
  plastik: { sell: 20, icon: '🥤' },
  // Hasil mining
  batu: { sell: 15, icon: '🪨' },
  emas: { sell: 500, icon: '🪙' },
  permata: { sell: 1000, icon: '💎' },
  coal: { sell: 25, icon: '⚫' },
  // Hasil mancing
  ikan: { sell: 40, icon: '🐟' },
  lobster: { sell: 200, icon: '🦞' },
  gurita: { sell: 150, icon: '🐙' },
  // Hasil berburu
  daging: { sell: 60, icon: '🥩' },
  kulit: { sell: 100, icon: '🟫' },
  taring: { sell: 250, icon: '🦷' }
};

// Item shop yang bisa dibeli.
const SHOP_ITEMS = {
  fishingrod: { price: 500, icon: '🎣', label: 'Pancing' },
  pickaxe: { price: 800, icon: '⛏️', label: 'Kapak tambang' },
  machete: { price: 300, icon: '🪓', label: 'Parang tebang' },
  bow: { price: 1000, icon: '🏹', label: 'Busur panah' },
  sword: { price: 2000, icon: '⚔️', label: 'Pedang' },
  potion: { price: 150, icon: '🧪', label: 'Ramuan penyembuh (+50 HP)' },
  // Pet
  kucing: { price: 3000, icon: '🐈', label: 'Kucing peliharaan' },
  anjing: { price: 5000, icon: '🐕', label: 'Anjing peliharaan' }
};

// Job/skill system.
const JOBS = {
  doc: { label: 'Dokter', icon: '🩺', desc: 'Merawat pemain lain, bayaran per sesi.', unlockLevel: 3 },
  maling: { label: 'Maling', icon: '🥷', desc: 'Mencuri Mooncoin dari pemain lain (opt-in, ada cooldown & batas).', unlockLevel: 5 },
  pedagang: { label: 'Pedagang', icon: '🧳', desc: 'Diskon 10% beli, bonus 10% jual.', unlockLevel: 2 },
  penambang: { label: 'Penambang', icon: '⛏️', desc: 'Bonus hasil mining +50%.', unlockLevel: 4 },
  penebang: { label: 'Penebang', icon: '🪓', desc: 'Bonus hasil tebang +50%.', unlockLevel: 1 }
};

// Level/EXP curve: EXP needed = level * 100.
function expForLevel(level) {
  return level * 100;
}

function defaultPlayer() {
  return {
    registered: true,
    level: 1,
    exp: 0,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    money: 100, // starting Mooncoin
    bank: 0,
    job: null,
    inventory: {},
    equipment: {},
    pet: null,
    cooldowns: {},
    stealOptIn: false, // maling: pemain harus setuju bisa dijadiin target
    stats: { gather: 0, craft: 0, quest: 0, steal: 0, heal: 0, trade: 0 },
    wins: 0, losses: 0, draws: 0, streak: 0,
    createdAt: Date.now()
  };
}

async function load() {
  return await database.load('rpgUser');
}

async function save(data) {
  database.save('rpgUser', data);
}

async function getPlayer(jid) {
  const data = await load();
  return data[jid] || null;
}

async function register(jid) {
  const data = await load();
  if (data[jid]) return { ok: false, message: 'Kamu udah terdaftar di Moonveil World.' };
  data[jid] = defaultPlayer();
  await save(data);
  return { ok: true, player: data[jid] };
}

async function updatePlayer(jid, updates) {
  const data = await load();
  if (!data[jid]) return null;
  Object.assign(data[jid], updates);
  await save(data);
  return data[jid];
}

function isOnCooldown(player, action) {
  if (!player?.cooldowns?.[action]) return false;
  const elapsed = Date.now() - player.cooldowns[action];
  const cdMs = (COOLDOWNS[action] || 0) * MS_PER_HOUR;
  return elapsed < cdMs;
}

function cooldownLeft(player, action) {
  if (!player?.cooldowns?.[action]) return 0;
  const elapsed = Date.now() - player.cooldowns[action];
  const cdMs = (COOLDOWNS[action] || 0) * MS_PER_HOUR;
  const left = cdMs - elapsed;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

function setCooldown(player, action) {
  if (!player.cooldowns) player.cooldowns = {};
  player.cooldowns[action] = Date.now();
}

// Tambah EXP, auto level up.
function addExp(player, amount) {
  player.exp += amount;
  let leveled = false;
  while (player.exp >= expForLevel(player.level)) {
    player.exp -= expForLevel(player.level);
    player.level++;
    player.maxHp += 20;
    player.hp = player.maxHp;
    player.maxStamina += 10;
    player.stamina = player.maxStamina;
    leveled = true;
  }
  return leveled;
}

// Tambah item ke inventory.
function addItem(player, item, qty = 1) {
  if (!player.inventory) player.inventory = {};
  player.inventory[item] = (player.inventory[item] || 0) + qty;
}

// Hapus item dari inventory.
function removeItem(player, item, qty = 1) {
  if (!player.inventory?.[item] || player.inventory[item] < qty) return false;
  player.inventory[item] -= qty;
  if (player.inventory[item] <= 0) delete player.inventory[item];
  return true;
}

// Cek stamina cukup.
function hasStamina(player, cost) {
  return (player.stamina || 0) >= cost;
}

function useStamina(player, cost) {
  player.stamina = Math.max(0, player.stamina - cost);
}

// Healing.
function heal(player, amount) {
  player.hp = Math.min(player.maxHp, player.hp + amount);
}

// Format waktu cooldown.
function formatTime(seconds) {
  if (seconds <= 0) return 'siap';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s}d`;
}

// Validator numerik ketat di level engine.
function validateAmount(input, min = 1, max = 1000000) {
  if (typeof input === 'string') {
    if (!/^\d+$/.test(input.trim())) return null;
    input = Number(input);
  }
  if (typeof input !== 'number') return null;
    if (!Number.isInteger(input)) return null;
  if (input < min || input > max) return null;
  if (!Number.isSafeInteger(input)) return null;
  return input;
}

// Migrasi schema pemain lama.
function migratePlayer(player) {
  if (!player) return null;
  if (player.bank === undefined) player.bank = 0;
  if (player.stealOptIn === undefined) player.stealOptIn = false;
  if (!player.equipment) player.equipment = {};
  if (player.pet === undefined) player.pet = null;
  if (!player.stats) player.stats = { gather: 0, craft: 0, quest: 0, steal: 0, heal: 0, trade: 0 };
  if (player.wins === undefined) player.wins = 0;
  if (player.losses === undefined) player.losses = 0;
  if (player.draws === undefined) player.draws = 0;
  if (player.streak === undefined) player.streak = 0;
  if (player.achievements === undefined) player.achievements = [];
  if (!player.cooldowns) player.cooldowns = {};
  if (!player.inventory) player.inventory = {};
  return player;
}

function getRank(level) {
  if (level >= 50) return 'Legend';
  if (level >= 30) return 'Master';
  if (level >= 20) return 'Expert';
  if (level >= 10) return 'Adept';
  if (level >= 5) return 'Apprentice';
  return 'Novice';
}

module.exports = {
  MS_PER_HOUR, MS_PER_DAY, COOLDOWNS, RESOURCES, SHOP_ITEMS, JOBS,
  MAX_STEAL: 50, STEAL_FAIL_CHANCE: 0.4,
  expForLevel, defaultPlayer,
  load, save, getPlayer, register, updatePlayer,
  isOnCooldown, cooldownLeft, setCooldown,
  addExp, addItem, removeItem, hasStamina, useStamina, heal, formatTime,
  validateAmount, migratePlayer, getRank
};
