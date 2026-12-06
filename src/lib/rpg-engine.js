// Moonveil World — RPG engine persisten.
// Data pemain dan metadata ekonomi berbagi satu snapshot rpg-user.json.
// Mata uang: Mooncoin (MC). Terpisah dari poin chat/game.

const database = require('./database');
const tx = require('./rpg-transaction');
const { getSender } = require('./permissions');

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
    wins: 0, losses: 0, draws: 0, streak: 0, achievements: [],
    createdAt: Date.now()
  };
}

async function load() {
  const { [tx.META]: _, ...players } = await tx.read(database.getFilePath('rpgUser'));
  for (const p of Object.values(players)) migratePlayer(p);
  return players;
}

async function save(data) {
  return mutate(null, state => {
    for (const key of Object.keys(state)) if (key !== tx.META) delete state[key];
    Object.assign(state, data);
  });
}

async function getPlayer(jid) {
  const state = await tx.read(database.getFilePath('rpgUser'));
  return jid !== tx.META && Object.hasOwn(state, jid) ? migratePlayer(state[jid]) : null;
}

function register(jid, msg) {
  return mutate(tx.transactionId(msg, 'rpgdaftar'), state => {
    if (Object.hasOwn(state, jid)) return tx.unchanged({ ok: false, message: 'Kamu udah terdaftar di Moonveil World.' });
    return { ok: true, player: state[jid] = defaultPlayer() };
  });
}

function updatePlayer(jid, updates) {
  return mutate(null, state => (jid !== tx.META && Object.hasOwn(state, jid)) ? Object.assign(state[jid], updates) : tx.unchanged(null));
}

function unchanged(text, extras) {
  return tx.unchanged({ ...extras, text });
}

// Game → RPG EXP + stats. Satu pesan WA = satu reward (idempotent via receipt).
// outcome: 'win' | 'loss' | 'draw' | null (null = participation/trivia correct).
// Poin chat/game gak disentuh di sini; addPoint yang handle itu.
const ACHIEVEMENTS = {
  firstWin: { id: 'firstWin', label: '🏆 Kemenangan Pertama', check: p => p.wins >= 1 },
  streak3: { id: 'streak3', label: '🔥 Streak 3', check: p => p.streak >= 3 },
  streak5: { id: 'streak5', label: '⚡ Streak 5', check: p => p.streak >= 5 },
  streak10: { id: 'streak10', label: '🌟 Streak 10', check: p => p.streak >= 10 },
  wins10: { id: 'wins10', label: '⚔️ Veteran 10 Win', check: p => p.wins >= 10 },
  wins50: { id: 'wins50', label: '👑 Champion 50 Win', check: p => p.wins >= 50 },
};

async function awardPlay(jid, { amount = 5, outcome = null, txId, chatId } = {}) {
  if (!jid || !Number.isSafeInteger(amount) || amount < 0) return null;
  if (amount === 0 && !outcome) return null; // no-op: no EXP and no outcome
  const receipt = txId ? JSON.stringify(['game-reward', chatId ?? null, jid, txId]) : null;
  return mutate(receipt, (state, meta) => {
    if (chatId && amount > 0) {
      const group = ((meta.gamePoints ||= {})[chatId] ||= {});
      const next = (group[jid] ?? 0) + amount;
      if (!Number.isSafeInteger(next)) throw new RangeError('Poin game di luar batas.');
      group[jid] = next;
    }
    const player = Object.hasOwn(state, jid) ? state[jid] : null;
    if (!player) {
      const result = { awarded: false, reason: 'not-registered' };
      return chatId && amount > 0 ? result : tx.unchanged(result);
    }
    const before = { wins: player.wins, losses: player.losses, draws: player.draws, streak: player.streak };
    if (outcome === 'win') { player.wins++; player.streak++; }
    else if (outcome === 'loss') { player.losses++; player.streak = 0; }
    else if (outcome === 'draw') { player.draws++; }
    const leveled = addExp(player, amount);
    // Achievement check: only add NEW achievements
    const newAchievements = [];
    for (const ach of Object.values(ACHIEVEMENTS)) {
      if (ach.check(player) && !player.achievements.includes(ach.id)) {
        player.achievements.push(ach.id);
        newAchievements.push(ach);
      }
    }
    return {
      awarded: true, exp: amount, leveled, level: player.level,
      outcome, stats: { wins: player.wins, losses: player.losses, draws: player.draws, streak: player.streak },
      statsDelta: {
        wins: player.wins - before.wins,
        losses: player.losses - before.losses,
        draws: player.draws - before.draws,
        streak: player.streak - before.streak,
      },
      newAchievements,
    };
  });
}

function getAchievements(player) {
  return Object.values(ACHIEVEMENTS).filter(a => player?.achievements?.includes(a.id));
}

function validPlayer(p) {
  for (const field of ['money', 'bank', 'level', 'exp', 'hp', 'maxHp', 'stamina', 'maxStamina']) {
    if (validateAmount(p[field], field === 'level' ? 1 : 0, Number.MAX_SAFE_INTEGER) !== p[field]) {
      throw new RangeError('Saldo atau nilai RPG di luar batas.');
    }
  }
  for (const qty of Object.values(p.inventory)) {
    if (!Number.isSafeInteger(qty) || qty < 1) throw new RangeError('Jumlah inventory di luar batas.');
  }
}

function mutate(id, apply) {
  return tx.atomic('rpgUser', [], id, async state => {
    let meta = state[tx.META];
    if (meta?.schema !== 1) {
      if (meta?.schema !== undefined) throw new Error('Versi data RPG tidak didukung.');
      const guildFile = database.getFilePath('rpgGuilds');
      const guilds = await tx.read(guildFile);
      const players = Object.keys(state).filter(key => key !== tx.META);
      if (players.length) await tx.backup(database.getFilePath('rpgUser'), state);
      if (Object.keys(guilds).length) await tx.backup(guildFile, guilds);
      meta = state[tx.META] = { ...meta, schema: 1, guilds, listings: {} };
    }
    for (const [jid, p] of Object.entries(state)) if (jid !== tx.META) migratePlayer(p);
    const result = await apply(state, meta);
    for (const [jid, p] of Object.entries(state)) if (jid !== tx.META) validPlayer(p);
    return result;
  });
}

async function command(sock, msg, operation, apply) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  let reply;
  try {
    reply = await mutate(tx.transactionId(msg, operation), (state, meta) => {
      if (!sender || sender === tx.META || !Object.hasOwn(state, sender)) return unchanged('Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.');
      return apply(state[sender], state, meta, sender);
    });
  } catch (error) {
    if (!(error instanceof RangeError)) console.error('Penyimpanan RPG gagal:', error.code || error.name);
    reply = { text: error instanceof RangeError ? error.message : 'Penyimpanan RPG gagal. Cek status sebelum mengulangi.' };
  }
  return sock.sendMessage(jid, reply, { quoted: msg });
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
  if (!Number.isSafeInteger(input)) return null;
  if (input < min || input > max) return null;
  return input;
}

// Migrasi schema pemain lama.
function migratePlayer(player) {
  if (!player) return null;
  const defaults = defaultPlayer();
  for (const [field, value] of Object.entries(defaults)) if (player[field] === undefined) player[field] = value;
  player.stats = { ...defaults.stats, ...player.stats };
  for (const field of ['equipment', 'inventory', 'cooldowns']) player[field] ??= {};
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
  load, save, getPlayer, register, updatePlayer, mutate, command, unchanged, awardPlay, getAchievements,
  isOnCooldown, cooldownLeft, setCooldown,
  addExp, addItem, removeItem, hasStamina, useStamina, heal, formatTime,
  validateAmount, migratePlayer, getRank
};
