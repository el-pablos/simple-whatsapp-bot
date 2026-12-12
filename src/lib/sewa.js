// Sistem sewa bot Moonveil.
// Buyer bayar ke owner, owner kasih akses pake nomor bot (bukan nomor buyer).
// Tiap grup yang nyewa punya masa aktif; kalau habis, bot auto-leave.

const database = require('./database');
const { read, publish } = require('./rpg-transaction');
const { withLock } = require('./rental-lock');
const file = () => database.getFilePath('sewa');
const groupId = /^\d+(?:-\d+)?@g\.us$/;

const MS_PER_DAY = 86400000;

const PACKAGES = [
  { id: '7',  days: 7,  price: 5000,  label: '7 hari' },
  { id: '30', days: 30, price: 10000, label: '30 hari' },
  { id: '60', days: 60, price: 20000, label: '60 hari' }
];

const load = () => read(file());
function change(fn) {
  const target = file();
  return withLock(target, async () => {
    const data = await read(target);
    const before = JSON.stringify(data);
    const result = await fn(data);
    if (JSON.stringify(data) !== before) await publish(target, data);
    return result;
  });
}
function extend(data, chatId, days, now) {
  if (!groupId.test(chatId) || !Number.isSafeInteger(days) || days < 1 || days > 36500) throw new Error('Paket sewa tidak valid.');
  const entry = data[chatId];
  if (!entry) return data[chatId] = { expired: now + days * MS_PER_DAY, addedAt: now };
  if (!Number.isSafeInteger(entry.expired)) throw new Error('Expiry sewa tidak valid.');
  entry.expired = Math.max(entry.expired, now) + days * MS_PER_DAY;
  entry.renewedAt = now;
  return entry;
}
function add(chatId, days) { return change(data => extend(data, chatId, days, Date.now())); }

function activationReceipt(chatId, orderId) {
  return get(chatId).then(entry => entry?.orderReceipts?.[orderId] || null);
}
function activateOrder(chatId, { orderId, days, now, eligible }) {
  if (!groupId.test(chatId) || !/^MV-SW-[A-F0-9]{12}$/.test(orderId)) throw new Error('Order sewa tidak valid.');
  return change(async data => {
    const previous = data[chatId]?.orderReceipts?.[orderId];
    if (previous) return previous;
    // Recheck the paid order inside this lock: cleanup can already have reconciled
    // and removed the row while a retry was waiting for the lock.
    if (eligible && !await eligible()) return null;
    const activatedAt = now ?? Date.now();
    const entry = extend(data, chatId, days, activatedAt);
    return (entry.orderReceipts ||= {})[orderId] = { activatedAt, expiresAt: entry.expired };
  });
}
function remove(chatId) {
  return change(data => {
    if (data[chatId]?.orderReceipts) throw new Error('Gunakan cleanup durable untuk order sewa.');
    delete data[chatId];
  });
}
function cleanupExpired(chatId, reconcileAndLeave) {
  return change(async data => {
    const entry = data[chatId];
    if (!entry || !Number.isSafeInteger(entry.expired) || entry.expired > Date.now()) return false;
    if (!await reconcileAndLeave(entry)) return false;
    delete data[chatId];
    return true;
  });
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

module.exports = { PACKAGES, MS_PER_DAY, load, add, remove, activateOrder, activationReceipt, cleanupExpired, get, list, isActive, daysLeft, expired, expiringSoon, formatPrice, findPackage };
