// Sistem sewa bot Moonveil.
// Buyer bayar ke owner, owner kasih akses pake nomor bot (bukan nomor buyer).
// Grup expired hanya ditinggalkan bila operator opt-in.

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const database = require('./database');
const { privateJid } = require('./permissions');
const { read, publish } = require('./rpg-transaction');
const { withLock } = require('./rental-lock');
const file = () => database.getFilePath('sewa');
const groupId = /^\d+(?:-\d+)?@g\.us$/;
const invoiceHistory = () => path.join(database.basePath, '.rental', 'sewa-invoice-history.json');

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

function queueInvoice(entry, key, groupJid, kind, days, activatedAt) {
  (entry.activationInvoices ||= {})[key] = {
    ref: `MV-ACT-${randomBytes(16).toString('hex').toUpperCase()}`, groupJid, kind, days, activatedAt,
    expiresAt: entry.expired, recipients: null
  };
}

function addManual(chatId, days, key) {
  const history = invoiceHistory();
  const source = key?.remoteJid;
  const messageId = key?.id;
  if (typeof source !== 'string' || !(privateJid(source) || groupId.test(source)) || key.fromMe ||
      typeof messageId !== 'string' || !messageId.length || messageId.length > 128 || /[^!-~]/.test(messageId)) {
    throw new Error('ID pesan aktivasi tidak valid.');
  }
  // WA replay can arrive under another PN/LID alias; don't key by target or package.
  const id = createHash('sha256').update(`sewaadd\0${messageId}`).digest('hex');
  return change(async data => {
    if (Object.values(data).some(row => row?.activationInvoices?.[id]) || Object.hasOwn(await read(history), id)) return null;
    const now = Date.now();
    const entry = extend(data, chatId, days, now);
    queueInvoice(entry, id, chatId, 'manual', days, now);
    return { id, expired: entry.expired };
  });
}

function claimInvoice(chatId, id, recipients) {
  return change(data => {
    const row = data[chatId];
    const record = row?.activationInvoices?.[id];
    if (record?.groupJid !== chatId || record.recipients !== null || record.expiresAt <= Date.now()) return null;
    const receipt = row.orderReceipts?.[id];
    if (record.kind === 'checkout' && (!receipt || receipt.activatedAt !== record.activatedAt || receipt.expiresAt !== record.expiresAt)) return null;
    record.recipients = recipients;
    return record;
  });
}

function noteInvoiceRelay(chatId, id, jid, messageId) {
  return change(data => {
    const record = data[chatId]?.activationInvoices?.[id]?.recipients?.[jid];
    if (record?.status === 'uncertain' && record.messageId === messageId) record.status = 'relayed';
  });
}

// shortcut: keep replay receipts indefinitely in JSON; move to indexed storage if volume grows.
async function archiveInvoices(entry, history) {
  const invoices = entry?.activationInvoices;
  if (!invoices || !Object.keys(invoices).length) return;
  const dir = path.dirname(history);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(dir);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) throw new Error('Folder invoice tidak privat.');
  await publish(history, { ...await read(history), ...invoices });
}

function activationReceipt(chatId, orderId) {
  return get(chatId).then(entry => entry?.orderReceipts?.[orderId] || null);
}
function activateOrder(chatId, { orderId, days, now, eligible, invoice = false }) {
  if (!groupId.test(chatId) || !/^MV-SW-[A-F0-9]{12}$/.test(orderId)) throw new Error('Order sewa tidak valid.');
  return change(async data => {
    const previous = data[chatId]?.orderReceipts?.[orderId];
    if (previous) return previous;
    // Recheck the paid order inside this lock: cleanup can already have reconciled
    // and removed the row while a retry was waiting for the lock.
    if (eligible && !await eligible()) return null;
    const activatedAt = now ?? Date.now();
    const entry = extend(data, chatId, days, activatedAt);
    if (invoice) queueInvoice(entry, orderId, chatId, 'checkout', days, activatedAt);
    return (entry.orderReceipts ||= {})[orderId] = { activatedAt, expiresAt: entry.expired };
  });
}
function remove(chatId) {
  const history = invoiceHistory();
  return change(async data => {
    if (data[chatId]?.orderReceipts) throw new Error('Gunakan cleanup durable untuk order sewa.');
    await archiveInvoices(data[chatId], history);
    delete data[chatId];
  });
}
function cleanupExpired(chatId, reconcileAndLeave) {
  const history = invoiceHistory();
  return change(async data => {
    const entry = data[chatId];
    if (!entry || !Number.isSafeInteger(entry.expired) || entry.expired > Date.now()) return false;
    if (!await reconcileAndLeave(entry)) return false;
    await archiveInvoices(entry, history);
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

module.exports = { PACKAGES, MS_PER_DAY, load, add, remove, activateOrder, activationReceipt, cleanupExpired, get, list, isActive, daysLeft, expired, expiringSoon, formatPrice, findPackage,
  addManual, claimInvoice, noteInvoiceRelay };
