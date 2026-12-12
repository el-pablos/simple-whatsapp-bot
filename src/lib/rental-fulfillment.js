const sewa = require('./sewa');
const { actor, approver, store, groupInfo, text } = require('./rental-chat');
const { relay } = require('./rental-review');
const { renderSlip } = require('./rental-copy');
const { sameBuyer, ORDER_ID } = require('./rental-orders');
const { privateJid, getBotJids } = require('./permissions');

const canActivate = o => o?.payment === 'verified' && o.fulfillment === 'needs_retry' && o.activatedAt === undefined;
async function sendSlip(sock, order) {
  if (order.fulfillment !== 'active' || order.expiresAt <= Date.now() || order.slip?.status !== 'queued') return;
  await relay(sock, order, 'slip', order.buyerJid, { text: renderSlip(order) });
}
async function fulfillSewa(sock, input, { recovery = false } = {}) {
  const db = store(sock);
  let o = await db.getOrder(input.id);
  if (o?.kind !== 'sewa' || o.payment !== 'verified') return o;
  if (canActivate(o)) {
    const receipt = await sewa.activationReceipt(o.groupJid, o.id) || (!recovery && await sewa.activateOrder(o.groupJid, {
      orderId: o.id, days: o.days,
      eligible: async () => canActivate(await db.getOrder(o.id)) && Boolean(await groupInfo(sock, o.groupJid, o.buyerIds))
    }));
    if (receipt && (receipt.expiresAt <= Date.now() || await groupInfo(sock, o.groupJid, o.buyerIds))) {
      o = await db.markActive({ id: o.id, activationKey: o.id, ...receipt });
    } else o = await db.getOrder(o.id);
  }
  if (o?.fulfillment === 'active') {
    if (o.expiresAt <= Date.now()) return db.markActive({ id: o.id, activationKey: o.id, activatedAt: o.activatedAt, expiresAt: o.expiresAt });
    if (o.slip?.status === 'queued' && await groupInfo(sock, o.groupJid, o.buyerIds)) await sendSlip(sock, o);
  }
  return o;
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
    if (!bot.length) return false;
    if (!meta.participants.some(p => [p.id, p.jid, p.lid, p.phoneNumber].map(privateJid).some(id => bot.includes(id)))) return true;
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
  return text(sock, who.jid, o?.fulfillment === 'active' ? `Order ${id}: sewa grup aktif.` :
    o?.fulfillment === 'expired' ? `Order ${id}: masa aktif sudah habis.` :
    `Order ${id}: pembayaran terverifikasi, aktivasi belum berhasil. Cek akses ke grup yang sama; jangan bayar ulang.`);
}
module.exports = { fulfillSewa, recoverSewa, leaveExpired, resumeSewa, sendSlip };
