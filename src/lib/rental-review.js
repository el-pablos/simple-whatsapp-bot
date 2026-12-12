const { proto, generateMessageIDV2 } = require('@whiskeysockets/baileys');
const { privateJid, getBotJids } = require('./permissions');
const { actor, approver, store, text, keyId, action } = require('./rental-chat');
const { ORDER_ID, sameBuyer, proofPromptFor } = require('./rental-orders');
const { clean, rupiah, product } = require('./rental-copy');
const { ownProof, readProofMedia } = require('./rental-proof');
const config = require('../../config');

function privateActor(sock, msg) {
  const who = actor(msg.key);
  return who && !who.group && !getBotJids(sock).map(privateJid).some(id => who.buyerIds.includes(id)) ? who : null;
}
function noticeCaption(order, prefix) {
  return [`𝗠𝗢𝗢𝗡𝗩𝗘𝗜𝗟 𝗘𝗗𝗜𝗧𝗢𝗥𝗜𝗔 | 𝗢𝗥𝗗𝗘𝗥 𝗠𝗔𝗦𝗨𝗞`,
    `Id: ${order.id}`, `Buyer: ${clean(order.buyerName)} · ${order.buyerJid}`,
    `Paket: ${product(order.kind)} · ${order.label}`,
    ...(order.groupJid ? [`Grup: ${order.groupName} (${order.groupJid})`] : []),
    `Total: ${rupiah(order.price)} · ${clean(order.accountLabel, 'rekening order')}`,
    order.latePayment ? 'Status: transfer terlambat; cek mutasi dan selesaikan manual.' : 'Status: menunggu verifikasi; cek mutasi, bukan hanya gambar.',
    `${prefix}acc ${order.id} atau ${prefix}tolak ${order.id}`].join('\n');
}
async function relay(sock, order, channel, destination, content) {
  const db = store(sock);
  const messageId = generateMessageIDV2(sock.user?.id);
  if (!await db.claimSend(order.id, channel, destination, messageId)) return (await db.getOrder(order.id))?.[channel]?.status;
  let id;
  try {
    const sent = await sock.sendMessage(destination, content, { messageId });
    if (privateJid(sent?.key?.remoteJid) === destination) id = sent.key.id;
  } catch { /* Transport may have accepted the message. Never guess it's safe to resend. */ }
  return (await db.finishSend(order.id, channel, id))?.status;
}
async function notifyApprover(sock, order) {
  const to = approver(sock);
  if (!to || order.payment !== 'review' || order.notice?.status !== 'queued') return order.notice?.status;
  const bytes = await store(sock).readProof(order.proof);
  return relay(sock, order, 'notice', to, { image: bytes, mimetype: order.proof.mime, caption: noticeCaption(order, config.commandPrefix) });
}
async function confirm(sock, msg, id) {
  const who = privateActor(sock, msg);
  if (!who) return;
  const db = store(sock);
  const row = await db.getOrder(id);
  if (!row || !sameBuyer(row, who.buyerIds)) return text(sock, who.jid, 'Order nggak ditemukan di DM ini.');
  try {
    const order = await db.confirmOrder({ id, buyerJid: row.buyerJid });
    if (order.payment !== 'review') return text(sock, who.jid, `Order ${id}: ${order.payment === 'verified' ? 'sudah diverifikasi.' : 'ditolak. Hubungi approver buat tindak lanjut.'}`);
    const phase = await notifyApprover(sock, order).catch(() => 'uncertain');
    return text(sock, who.jid, phase === 'relayed' ? `Order ${id} menunggu verifikasi.` : `Order ${id} menunggu verifikasi; pengiriman ke approver belum pasti. Jangan bayar ulang. Hubungi approver dengan ID ini.`);
  } catch (e) {
    return text(sock, who.jid, e.code === 'PROOF_REQUIRED' ? 'Bukti bayar belum masuk. Balas Payment Details dengan gambar bukti dulu.' :
      e.code === 'DRAFT_EXPIRED' ? 'Checkout ini kedaluwarsa. Kalau sudah transfer, hubungi approver pakai ID order; jangan bayar ulang.' : 'Status belum bisa dipastikan. Cek ulang ID order, jangan transfer ulang.');
  }
}
async function decide(sock, msg, args, decision) {
  const who = privateActor(sock, msg);
  const reviewer = approver(sock);
  if (!who || !reviewer || !who.buyerIds.includes(reviewer)) return;
  const [id] = args;
  if (args.length !== 1 || !ORDER_ID.test(id)) return text(sock, who.jid, `Pakai ${config.commandPrefix}${decision === 'approve' ? 'acc' : 'tolak'} <ID order>.`);
  const db = store(sock);
  const order = await db.getOrder(id);
  if (!order || order.payment === 'waiting_proof') return text(sock, who.jid, 'Order belum masuk verifikasi.');
  if (order.payment !== 'review') return text(sock, who.jid, `Order ${id} sudah diputuskan. Jangan approve ulang.`);
  if (decision === 'reject') {
    const result = await db.reviewOrder({ id, approverJid: reviewer, decision });
    if (result.changed) await text(sock, order.buyerJid, `Order ${id} ditolak. Hubungi approver di DM untuk tindak lanjut; refund tidak otomatis.`).catch(() => {});
    return text(sock, who.jid, `Order ${id} ditolak.`);
  }
  if (order.latePayment) return text(sock, who.jid, `Order ${id}: transfer terlambat. Cek mutasi dan selesaikan manual, jangan approve ulang.`);
  const prompt = await text(sock, who.jid, `Order ${id} · ${rupiah(order.price)}. Cek nominal dan rekening order di mutasi. Kalau transfernya unik dan cocok, reply pesan ini dengan referensi dari mutasi. Kalau ragu, tahan manual.`);
  if (keyId(prompt?.key?.id)) await db.setPrompt(id, 'reviewPrompt', prompt.key.id, who.jid);
}
function quotedHere(context, who, sock) {
  if (!keyId(context?.stanzaId)) return null;
  if (context.remoteJid && privateJid(context.remoteJid) !== who.jid) return null;
  const bot = sock.user;
  if (context.participant && ![bot?.id, bot?.lid, bot?.phoneNumber].map(privateJid).filter(Boolean).includes(privateJid(context.participant))) return null;
  return context.stanzaId;
}
async function handleReviewInput(sock, msg, onVerified) {
  const who = privateActor(sock, msg);
  if (!who || !keyId(msg.key.id)) return false;
  const button = action(msg.message);
  if (button?.id.endsWith(':confirm')) {
    const o = (await store(sock).list()).find(row => sameBuyer(row, who.buyerIds) && row.proofPrompts?.some(p =>
      p.chat === who.jid && p.confirm?.key === button.id && (!button.quoted || button.quoted === p.confirm.messageId)));
    if (!o) return false;
    await confirm(sock, msg, o.id);
    return true;
  }
  const incoming = ownProof(msg.message);
  if (incoming) {
    const { media, type } = incoming;
    const caption = typeof media.caption === 'string' ? media.caption.trim().split(/\s+/) : [];
    const explicit = caption[0] === `${config.commandPrefix}bukti` && caption.length === 2 && ORDER_ID.test(caption[1]);
    const quoted = quotedHere(media.contextInfo, who, sock);
    if (!explicit && !quoted) return false;
    const db = store(sock);
    const order = explicit ? await db.getOrder(caption[1]) : (await db.list()).find(o => proofPromptFor(o, who.jid, quoted) && sameBuyer(o, who.buyerIds));
    if (!order || !sameBuyer(order, who.buyerIds)) return false;
    if (order.payment !== 'waiting_proof') { await text(sock, who.jid, 'Bukti order ini sudah dikunci.'); return true; }
    const promptId = proofPromptFor(order, who.jid, quoted);
    if (!promptId) return false;
    if (order.proofSourceIds?.includes(msg.key.id)) return true;
    try {
      const bytes = await readProofMedia(media, type);
      const received = await db.recordProof({ id: order.id, buyerJid: order.buyerJid, media: bytes, mime: media.mimetype, sourceId: msg.key.id, promptId, promptChat: who.jid });
      await db.collectProofs().catch(() => {});
      await text(sock, who.jid, `Bukti bayar diterima.${received.latePayment ? ' Order kedaluwarsa, approver akan cek manual. Jangan bayar ulang.' : ''} Tekan Konfirmasi Pembayaran atau ketik ${config.commandPrefix}konfirmasi ${order.id}.`);
    } catch { await text(sock, who.jid, 'Bukti bayar tidak valid atau belum tersimpan. Kirim foto/file JPG, PNG, atau WebP (maksimal 5 MiB) lewat DM.'); }
    return true;
  }
  const reviewer = approver(sock);
  const reply = msg.message.extendedTextMessage;
  const quoted = quotedHere(reply?.contextInfo, who, sock);
  if (!reviewer || !who.buyerIds.includes(reviewer) || !quoted || typeof reply?.text !== 'string') return false;
  const db = store(sock);
  const o = (await db.list()).find(row => row.reviewPrompt === quoted && row.reviewPromptChat === who.jid);
  if (!o) return false;
  try {
    const result = await db.reviewOrder({ id: o.id, approverJid: reviewer, decision: 'approve', promptId: quoted, verifiedRef: reply.text });
    if (result.changed) await onVerified?.(sock, result.order);
    await text(sock, who.jid, `Order ${o.id}: pembayaran terverifikasi. Status layanan dicek terpisah.`);
  } catch (e) {
    await text(sock, who.jid, e.code === 'REFERENCE_USED' ? 'Referensi sudah terpakai. Cek mutasi; order tidak diaktifkan.' :
      e.code === 'INVALID_REFERENCE' ? 'Referensi dari mutasi belum valid. Tahan order kalau transaksi uniknya belum ketemu.' : 'Keputusan atau aktivasi belum bisa dipastikan. Cek status order; jangan approve ulang.');
  }
  return true;
}
async function recoverNotices(sock) {
  const db = store(sock);
  if (!(await db.list()).length) return;
  await db.recoverSends();
  await db.collectProofs();
  for (const order of await db.list()) await notifyApprover(sock, order).catch(() => {});
}
async function noteReceipts(sock, updates) {
  const { DELIVERY_ACK, READ, PLAYED } = proto.WebMessageInfo.Status;
  for (const { key, update } of updates || []) {
    const jid = privateJid(key?.remoteJid);
    if (jid && key.fromMe && keyId(key.id) && [DELIVERY_ACK, READ, PLAYED].includes(update?.status)) {
      const db = store(sock);
      if ((await db.list()).some(o => [o.notice, o.slip].some(s => s?.jid === jid && s.messageId === key.id))) await db.noteDelivery(jid, key.id);
    }
  }
}
async function orderCheck(sock, msg, args) {
  const who = privateActor(sock, msg);
  if (!who?.buyerIds.includes(approver(sock)) || args.length !== 1) return;
  const o = await store(sock).getOrder(args[0]);
  if (!o) return text(sock, who.jid, 'Order nggak ditemukan.');
  const phase = s => s ? `${s.status}${s.deliveredAt ? ' (receipt penerima)' : ''}` : '-';
  return text(sock, who.jid, `Order ${o.id} · ${product(o.kind)}
Bayar: ${o.payment}${o.latePayment ? ' (transfer terlambat; manual)' : ''}
Layanan: ${o.fulfillment}
Notice: ${phase(o.notice)}
Slip: ${phase(o.slip)}
Cek mutasi dan DM penerima kalau pengiriman belum pasti. Jangan kirim ulang otomatis.`);
}
module.exports = { confirm, decide, orderCheck, handleReviewInput, recoverNotices, noteReceipts, relay, privateActor };
