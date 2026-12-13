const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { generateWAMessageFromContent, generateMessageIDV2, proto } = require('@whiskeysockets/baileys');
const config = require('../../config');
const database = require('./database');
const sewa = require('./sewa');
const { privateJid, getBotJids } = require('./permissions');
const { unwrapMessage } = require('./message');
const { createOrders, PACKAGES, GROUP_ID, hash, sameBuyer, proofPromptFor } = require('./rental-orders');
const { banner, clean, details, wib } = require('./rental-copy');

const menus = new Map();
const WINDOW = 15 * 60000;
const ids = (...values) => [...new Set(values.map(privateJid).filter(Boolean))];
const keyId = value => typeof value === 'string' && value.length > 0 && value.length <= 128 ? value : null;
const ownIds = sock => ids(...getBotJids(sock));
function actor(key) {
  if (!key || key.fromMe) return null;
  const group = GROUP_ID.test(key.remoteJid);
  const jid = privateJid(group ? key.participant : key.remoteJid);
  if (!jid) return null;
  const buyerIds = group ? ids(jid, key.participantPn, key.participantLid, key.participantAlt) : ids(jid, key.senderPn, key.senderLid, key.remoteJidAlt);
  if (buyerIds.filter(x => x.endsWith('@lid')).length > 1 || buyerIds.filter(x => x.endsWith('@s.whatsapp.net')).length > 1) return null;
  return { jid, buyerIds, group, phoneJid: buyerIds.find(x => x.endsWith('@s.whatsapp.net')) };
}
function approver(sock) {
  const jid = privateJid(config.rental.approverJid);
  const bot = ownIds(sock);
  if (!jid || !bot.some(id => id.split('@')[1] === jid.split('@')[1]) || bot.includes(jid)) return null;
  return jid;
}
function accounts() {
  return config.rental.accounts.filter(a => /^(?:gopay|bca)$/.test(a.id) && /^\d{8,16}$/.test(a.number) && clean(a.holder, '') === a.holder && a.holder)
    .map(a => ({ ...a, key: hash(`${a.id}\0${a.number}`) }));
}
function store(sock) {
  return createOrders({ dir: path.join(database.basePath, '.rental'), capacity: config.rental.capacity, approverJid: approver(sock) });
}
function enabled(sock, kind) {
  return Boolean(config.rental[kind] && approver(sock) && accounts().length &&
    (kind !== 'jadibot' || (Number.isSafeInteger(config.rental.capacity) && config.rental.capacity > 0)));
}
async function groupInfo(sock, group, buyerIds) {
  if (!GROUP_ID.test(group)) return null;
  try {
    const data = await sock.groupMetadata(group);
    if (data?.id !== group || !Array.isArray(data.participants) || typeof data.announce !== 'boolean') return null;
    const found = people => data.participants.find(p => ids(p.id, p.jid, p.lid, p.phoneNumber).some(jid => people.includes(jid)));
    const bot = found(ownIds(sock));
    return bot && found(buyerIds) && (!data.announce || ['admin', 'superadmin'].includes(bot.admin)) ? data : null;
  } catch { return null; }
}
const text = (sock, chat, value) => sock.sendMessage(chat, { text: value, linkPreview: null });
function buttonCard(sock, chat, actions) {
  if (typeof sock.relayMessage !== 'function' || !actions.length) return null;
  try {
    return generateWAMessageFromContent(chat, proto.Message.fromObject({ viewOnceMessage: { message: { interactiveMessage: {
      body: { text: 'Pilih untuk lanjut' }, nativeFlowMessage: { buttons: actions.map(([name, id]) => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: name, id }) })) }
    } } } }), { userJid: sock.user.id });
  } catch { return null; }
}
async function relayCard(sock, chat, card) {
  if (!card) return;
  try { await sock.relayMessage(chat, card.message, { messageId: card.key.id }); }
  catch { /* Text fallback remains usable; don't resend an ambiguous button. */ }
}
function action(message) {
  const m = unwrapMessage(message)?.interactiveResponseMessage;
  const n = m?.nativeFlowResponseMessage;
  if (!n || n.name !== 'quick_reply' || typeof n.paramsJson !== 'string' || n.paramsJson.length > 256) return null;
  try {
    const { id } = JSON.parse(n.paramsJson);
    if (typeof id === 'string' && /^mv:[a-f0-9]{24}:[a-z0-9]+$/.test(id)) return { id, quoted: m.contextInfo?.stanzaId };
  } catch { /* Ignore unknown envelopes, don't execute them as text commands. */ }
  return null;
}
const menuKey = jid => `${database.basePath}\0${jid}`;
function menu(jid) {
  const x = menus.get(menuKey(jid));
  if (x?.expiresAt > Date.now()) return x;
  menus.delete(menuKey(jid));
  return null;
}
async function showMenu(sock, who, context, caption, options) {
  const nonce = randomBytes(12).toString('hex');
  const fallback = `\nBalas ${options.map(([id]) => id).join(' / ')} dengan reply ke pesan ini.`;
  const card = buttonCard(sock, who.jid, options.map(([id, label]) => [label, `mv:${nonce}:${id}`]));
  const sent = await text(sock, who.jid, caption + fallback);
  for (const [k, x] of menus) if (x.expiresAt <= Date.now()) menus.delete(k);
  if (menus.size >= 512) menus.delete(menus.keys().next().value);
  menus.set(menuKey(who.jid), { ...context, nonce, options, textId: keyId(sent?.key?.id), buttonId: card?.key.id, expiresAt: Date.now() + WINDOW });
  await relayCard(sock, who.jid, card);
}
async function paymentDetails(sock, who, o) {
  const account = accounts().find(a => a.key === o.accountId);
  if (!account) return text(sock, who.jid, `Order ${o.id}: rekening order perlu dicek approver. Jangan transfer ulang.`);
  const key = `mv:${randomBytes(12).toString('hex')}:confirm`;
  const promptId = generateMessageIDV2(sock.user?.id);
  const card = buttonCard(sock, who.jid, [['Konfirmasi Pembayaran', key]]);
  // A prompt or button can arrive even when relay throws.
  const pending = await store(sock).setPrompt(o.id, 'proofPrompt', promptId, who.jid, {
    buyerIds: who.buyerIds, confirm: card ? { key, messageId: card.key.id } : undefined
  });
  if (pending?.payment !== 'waiting_proof' || !proofPromptFor(pending, who.jid, promptId)) return;
  await sock.sendMessage(who.jid, { text: details(o, account, config.commandPrefix), linkPreview: null }, { messageId: promptId });
  await relayCard(sock, who.jid, card);
}
async function orderStatus(sock, who, o) {
  if (o.payment === 'waiting_proof' && !o.proof && o.draftExpiresAt > Date.now() && enabled(sock, o.kind)) {
    if (o.kind === 'jadibot' && !who.phoneJid) {
      return text(sock, who.jid, `Order ${o.id}: chat dari akun WhatsApp yang punya nomor telepon untuk lihat instruksi bayar.`);
    }
    if (o.kind === 'jadibot' && !await require('./rental-jadibot').canSell(sock)) {
      return text(sock, who.jid, `Order ${o.id}: worker belum tersedia. Jangan transfer dulu.`);
    }
    if (o.kind === 'sewa' && !await groupInfo(sock, o.groupJid, who.buyerIds)) {
      return text(sock, who.jid, `Order ${o.id}: akses grup belum bisa diverifikasi. Jangan transfer dulu.`);
    }
    return paymentDetails(sock, who, o);
  }
  const status = o.payment === 'review' ? 'menunggu verifikasi' : o.payment === 'verified' ? 'pembayaran terverifikasi; aktivasi bisa dicek tanpa bayar ulang' : 'bukti diterima; konfirmasi dari DM';
  return text(sock, who.jid, `Order ${o.id}: ${status}.`);
}
async function startCheckout(sock, msg, { kind, groupJid } = {}) {
  const who = actor(msg.key);
  if (!who) return false;
  if (!who.group && kind === 'jadibot') {
    const active = (await store(sock).list()).find(o => o.kind === kind && o.fulfillment === 'active' && o.expiresAt > Date.now() && sameBuyer(o, who.buyerIds));
    if (active) {
      const label = require('./rental-jadibot').online(sock, active.id) ? 'JadiBot aktif' : 'Masa langganan berjalan, sesi belum siap';
      await text(sock, who.jid, `${label}. Sisa ${Math.ceil((active.expiresAt - Date.now()) / sewa.MS_PER_DAY)} hari · sampai ${wib.format(active.expiresAt)} WIB.`);
      return true;
    }
  }
  if (!enabled(sock, kind)) return false;
  if (who.group) {
    const destination = who.phoneJid || who.jid;
    await text(sock, msg.key.remoteJid, `${banner(kind, PACKAGES[kind])}\nLanjut di DM Moonveil. Jangan kirim bukti bayar ke grup.`);
    try { await startCheckout(sock, { key: { remoteJid: destination, senderLid: who.buyerIds.find(x => x.endsWith('@lid')) }, pushName: msg.pushName },
      { kind, groupJid: kind === 'sewa' ? msg.key.remoteJid : undefined }); }
    catch { /* No private fallback to the group. */ }
    return true;
  }
  if (ownIds(sock).some(id => who.buyerIds.includes(id))) return true;
  if (kind === 'sewa' && !GROUP_ID.test(groupJid)) {
    await text(sock, who.jid, `Kirim ID grup tujuan: ${config.commandPrefix}sewa <ID grup>. Pakai ${config.commandPrefix}groupid di grup buat cek ID.`);
    return true;
  }
  const group = kind === 'sewa' ? await groupInfo(sock, groupJid, who.buyerIds) : null;
  if (kind === 'sewa' && !group) {
    await text(sock, who.jid, 'Akses buyer dan Moonveil ke grup belum bisa diverifikasi. Cek anggota dan izin kirim dulu.');
    return true;
  }
  if (kind === 'sewa') {
    const o = await sewa.get(groupJid);
    if (sewa.isActive(o)) { await text(sock, who.jid, `Sewa grup aktif, sisa ${sewa.daysLeft(o)} hari · sampai ${wib.format(o.expired)} WIB.`); return true; }
  }
  const orders = store(sock);
  const pending = await orders.findOpen(who.buyerIds);
  if (pending) { await orderStatus(sock, who, pending); return true; }
  if (kind === 'jadibot' && !who.phoneJid) {
    await text(sock, who.jid, 'Chat JadiBot dari akun WhatsApp yang punya nomor telepon. Nomor LID belum bisa diverifikasi untuk pairing.');
    return true;
  }
  if (kind === 'jadibot' && !await require('./rental-jadibot').canSell(sock)) {
    await text(sock, who.jid, 'Checkout JadiBot belum dibuka. Worker belum siap.');
    return true;
  }
  const groupName = group && clean(group.subject, 'Grup tujuan');
  await showMenu(sock, who, { kind, groupJid, groupName, stage: 'package', buyerIds: who.buyerIds, buyerName: clean(msg.pushName) },
    `${banner(kind, PACKAGES[kind])}${group ? `\nGrup tujuan: ${groupName} (${groupJid})` : ''}`,
    PACKAGES[kind].map(p => [p.id, `${p.id} · ${p.label}`]));
  return true;
}
async function handleRentalInput(sock, msg) {
  const who = actor(msg.key);
  if (!who || who.group || !keyId(msg.key.id)) return false;
  const c = menu(who.jid);
  if (!c || !enabled(sock, c.kind) || !sameBuyer(c, who.buyerIds)) return false;
  const button = action(msg.message);
  const raw = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
  const quoted = msg.message.extendedTextMessage?.contextInfo?.stanzaId;
  const input = button?.id.startsWith(`mv:${c.nonce}:`) && (!button.quoted || button.quoted === c.buttonId) ? button.id.split(':')[2]
    : !button && quoted && quoted === c.textId ? raw.trim() : '';
  if (!c.options.some(([id]) => id === input)) return false;
  menus.delete(menuKey(who.jid));
  try {
    if (c.kind === 'sewa' && !await groupInfo(sock, c.groupJid, c.buyerIds)) {
      await text(sock, who.jid, 'Akses grup belum bisa diverifikasi. Belum ada instruksi transfer.');
      return true;
    }
    if (c.kind === 'sewa' && sewa.isActive(await sewa.get(c.groupJid))) {
      await text(sock, who.jid, 'Sewa grup sudah aktif. Cek status sebelum bayar.');
      return true;
    }
    if (c.kind === 'jadibot' && !who.phoneJid) {
      await text(sock, who.jid, 'Chat JadiBot dari akun WhatsApp yang punya nomor telepon. Nomor LID belum bisa diverifikasi untuk pairing.');
      return true;
    }
    if (c.kind === 'jadibot' && !await require('./rental-jadibot').canSell(sock)) {
      await text(sock, who.jid, 'Slot JadiBot belum siap. Jangan transfer dulu.');
      return true;
    }
    const available = accounts();
    if (c.stage === 'package' && available.length > 1) {
      await showMenu(sock, who, { ...c, stage: 'account', packageId: input }, 'Pilih metode pembayaran:',
        available.map((a, i) => [String(i + 1), a.label, a.key]));
      return true;
    }
    const account = c.stage === 'package' ? available[0] : available.find(a => a.key === c.options.find(([id]) => id === input)?.[2]);
    if (!account) { await text(sock, who.jid, 'Metode pembayaran sudah berubah. Buka ulang checkout.'); return true; }
    const o = await store(sock).createOrder({ ...c, buyerJid: who.jid, buyerIds: ids(...c.buyerIds, ...who.buyerIds),
      packageId: c.stage === 'account' ? c.packageId : input, accountId: account.key, accountLabel: account.label });
    await orderStatus(sock, who, o);
  } catch (e) {
    const messages = { CAPACITY_FULL: 'Slot JadiBot lagi penuh. Jangan transfer dulu.', GROUP_CHECKOUT_PENDING: 'Grup ini punya checkout yang belum selesai. Jangan transfer dulu.', ALREADY_ACTIVE: 'Nomor ini sudah punya langganan JadiBot.', IDENTITY_CONFLICT: 'Identitas order belum cocok. Hubungi approver, jangan transfer dulu.' };
    await text(sock, who.jid, messages[e.code] || 'Checkout belum bisa diproses. Buka ulang status sebelum transfer.');
  }
  return true;
}
module.exports = { actor, keyId, approver, enabled, groupInfo, store, text, action, startCheckout, handleRentalInput };
