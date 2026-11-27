// Sistem sewa bot Moonveil.
// Buyer bayar ke owner, owner kasih akses pake nomor bot (bukan nomor buyer).
// Tiap grup yang nyewa punya masa aktif; kalau habis, bot auto-leave.

const database = require('./database');

const MS_PER_DAY = 86400000;

const PACKAGES = [
  { id: '7',  days: 7,  price: 5000,  label: '7 hari' },
  { id: '30', days: 30, price: 10000, label: '30 hari' },
  { id: '60', days: 60, price: 20000, label: '60 hari' }
];

async function load() {
  return await database.load('sewa');
}

async function save(data) {
  database.save('sewa', data);
}

async function add(chatId, days) {
  const data = await load();
  const now = Date.now();
  if (!data[chatId]) {
    data[chatId] = { expired: now + days * MS_PER_DAY, addedAt: now };
  } else {
    const base = Math.max(data[chatId].expired, now);
    data[chatId].expired = base + days * MS_PER_DAY;
    data[chatId].renewedAt = now;
  }
  await save(data);
  return data[chatId];
}

async function remove(chatId) {
  const data = await load();
  delete data[chatId];
  await save(data);
}

async function get(chatId) {
  const data = await load();
  return data[chatId] || null;
}

async function list() {
  const data = await load();
  return Object.entries(data).map(([jid, info]) => ({ jid, ...info }));
}

function isActive(entry) {
  return entry && entry.expired > Date.now();
}

function daysLeft(entry) {
  if (!entry) return 0;
  const ms = entry.expired - Date.now();
  return Math.max(0, Math.ceil(ms / MS_PER_DAY));
}

// Cek semua grup, kembaliin daftar yang udah expired.
async function expired() {
  const all = await list();
  const now = Date.now();
  return all.filter(item => item.expired <= now);
}

// Grup yang masih aktif tapi tinggal <= 1 hari.
async function expiringSoon() {
  const all = await list();
  const now = Date.now();
  return all.filter(item => {
    const left = item.expired - now;
    return left > 0 && left <= MS_PER_DAY;
  });
}

function formatPrice() {
  return PACKAGES.map(pkg => `  ✦ ${pkg.label} — Rp ${pkg.price.toLocaleString('id-ID')} (ID: ${pkg.id})`).join('\n');
}

function findPackage(id) {
  return PACKAGES.find(pkg => pkg.id === String(id || '').trim());
}

module.exports = { PACKAGES, MS_PER_DAY, load, save, add, remove, get, list, isActive, daysLeft, expired, expiringSoon, formatPrice, findPackage };
