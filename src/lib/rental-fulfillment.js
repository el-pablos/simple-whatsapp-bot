const sewa = require('./sewa');
const { actor, approver, store, groupInfo, text } = require('./rental-chat');
const { relay } = require('./rental-review');
const { renderSlip } = require('./rental-copy');
const { sameBuyer, ORDER_ID } = require('./rental-orders');
const { privateJid, getBotJids } = require('./permissions');
const { notifyInvoice } = require('./sewa-invoice');

const canActivate = o => o?.payment === 'verified' && o.fulfillment === 'needs_retry' && o.activatedAt === undefined;
async function sendSlip(sock, order) {
  if (order.fulfillment !== 'active' || order.expiresAt <= Date.now() || order.slip?.status !== 'queued') return;
  await relay(sock, order, 'slip', order.buyerJid, { text: renderSlip(order) });
}
async function fulfillSewa(sock, input, { recovery = false } = {}) {
  const db = store(sock);
  let o = await db.getOrder(input.id);
  if (o?.kind !== 'sewa' || o.payment !== 'verified') return o;
  const { id, groupJid } = o;
  try {
    if (canActivate(o)) {
      const receipt = await sewa.activationReceipt(groupJid, id) || (!recovery && await sewa.activateOrder(groupJid, {
        orderId: id, days: o.days, invoice: true,
        eligible: async () => canActivate(await db.getOrder(id)) && Boolean(await groupInfo(sock, groupJid, o.buyerIds))
      }));
      if (receipt && (receipt.expiresAt <= Date.now() || await groupInfo(sock, groupJid, o.buyerIds))) {
        o = await db.markActive({ id, activationKey: id, ...receipt });
      } else o = await db.getOrder(id);
    }
    if (o?.fulfillment === 'active') {
      if (o.expiresAt <= Date.now()) return db.markActive({ id, activationKey: id, activatedAt: o.activatedAt, expiresAt: o.expiresAt });
      if (o.slip?.status === 'queued' && await groupInfo(sock, groupJid, o.buyerIds)) await sendSlip(sock, o);
    }
    return o;
  } finally {
    // Buyer membership still gates their slip, not the invoice for an already committed group term.
    if (o?.fulfillment === 'active' || canActivate(o)) await notifyInvoice(sock, groupJid, id).catch(() => {});
  }
}
async function recoverSewa(sock) {
  const db = store(sock);
  for (const o of await db.list()) if (o.kind === 'sewa' && o.payment === 'verified') {
    await fulfillSewa(sock, o, { recovery: true }).catch(() => {});
  }
}
async function leaveExpired(sock, jid) {
  return sewa.cleanupExpired(jid, async entry => {
    const db = store(sock);
    // Preserve the transaction in the order ledger before discarding the legacy row.
    for (const [id, receipt] of Object.entries(entry.orderReceipts || {})) {
      const o = await db.getOrder(id);
      if (o?.groupJid !== jid || o.payment !== 'verified') return false;
      if (o.fulfillment !== 'revoked') await db.markActive({ id, activationKey: id, ...receipt });
    }
    const meta = await sock.groupMetadata(jid).catch(() => null);
    if (meta?.id !== jid || !Array.isArray(meta.participants)) return false;
    const bot = getBotJids(sock).map(privateJid).filter(Boolean);
    if (!bot.length || !meta.participants.length) return false;
    const participants = meta.participants.map(p => [p.id, p.jid, p.lid, p.phoneNumber].map(privateJid).filter(Boolean));
    if (!participants.some(ids => ids.some(id => bot.includes(id)))) {
      const namespaces = new Set(bot.map(id => id.split('@')[1]));
      // No match across incomparable addressing modes is not proof of absence.
      return participants.every(ids => ids.some(id => namespaces.has(id.split('@')[1])));
    }
    await sock.sendMessage(jid, { text: '⏳ Masa sewa grup ini udah habis. Bot akan keluar. Sewa lagi di .sewa ya!' }).catch(() => {});
    try { await sock.groupLeave(jid); return true; }
    catch { return false; }
  });
}
async function resumeSewa(sock, msg, id) {
  const who = actor(msg.key);
  if (!who || who.group || !ORDER_ID.test(id)) return;
  const current = await store(sock).getOrder(id);
  const reviewer = approver(sock);
  if (current?.kind !== 'sewa' || (!sameBuyer(current, who.buyerIds) && !who.buyerIds.includes(reviewer))) {
    return text(sock, who.jid, 'Order nggak ditemukan di DM ini.');
  }
  if (current.payment !== 'verified') return text(sock, who.jid, `Order ${id} belum punya pembayaran terverifikasi. Kalau sudah transfer, hubungi approver; jangan bayar ulang.`);
  const o = await fulfillSewa(sock, current).catch(() => null);
  if (o?.fulfillment === 'active') {
    const allowed = await groupInfo(sock, o.groupJid, o.buyerIds);
    return text(sock, who.jid, allowed ? `Order ${id}: sewa grup aktif.` :
      `Order ${id}: masa sewa masih berjalan, tapi akses grup belum bisa diverifikasi. Cek akses grup yang sama; jangan bayar ulang.`);
  }
  return text(sock, who.jid, o?.fulfillment === 'expired' ? `Order ${id}: masa aktif sudah habis.` :
    `Order ${id}: pembayaran terverifikasi, aktivasi belum berhasil. Cek akses ke grup yang sama; jangan bayar ulang.`);
}
module.exports = { fulfillSewa, recoverSewa, leaveExpired, resumeSewa, sendSlip };
