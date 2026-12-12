const { generateMessageIDV2 } = require('@whiskeysockets/baileys');
const config = require('../../config');
const sewa = require('./sewa');
const { privateJid, getBotJids } = require('./permissions');
const { clean, wib } = require('./rental-copy');

const pn = jid => jid?.endsWith('@s.whatsapp.net');
const coherent = ids => ids.filter(pn).length <= 1 && ids.filter(id => !pn(id)).length <= 1;
const admin = role => role === 'admin' || role === 'superadmin';
async function bounded(op) {
  let timer;
  try {
    return await Promise.race([op(), new Promise(resolve => { timer = setTimeout(resolve, 8000, null); })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

function resolveRecipients(sock, group, meta) {
  const owners = new Set([config.ownerNumber && `${config.ownerNumber}@s.whatsapp.net`, ...config.ownerJids].map(privateJid).filter(Boolean));
  const admins = new Set((config.sewaInvoiceAdmins || []).flatMap(entry => {
    const [target, raw, extra] = entry.split('=');
    const jid = privateJid(raw);
    return target === group && jid && extra === undefined ? [jid] : [];
  }));
  const subject = meta?.id === group && typeof meta.subject === 'string' && Array.isArray(meta.participants) ? clean(meta.subject, '') : '';
  const rows = subject ? meta.participants.map(p => {
    const id = privateJid(p?.id), phone = privateJid(p?.phoneNumber), lid = privateJid(p?.lid);
    const ids = [...new Set([id, phone, lid].filter(Boolean))];
    const valid = id && (p.phoneNumber == null || pn(phone)) && (p.lid == null || lid?.endsWith('@lid')) && coherent(ids);
    return { ids, valid, phone: ids.find(pn), role: p?.admin };
  }) : [];
  const matches = jid => rows.filter(r => r.ids.includes(jid));
  const unique = row => row?.valid && row.ids.every(x => matches(x).length === 1);
  const own = getBotJids(sock).map(privateJid).filter(Boolean);
  const botRows = rows.filter(r => r.ids.some(id => own.includes(id)));
  const [bot] = botRows;
  const bots = [...new Set([...own, ...(bot?.ids || [])])];
  // Membership can be established by the socket's LID alone. DMs still need a verified PN.
  const ready = botRows.length === 1 && unique(bot) && coherent(bots);
  const recipients = {};
  for (const jid of new Set([...owners, ...admins])) {
    if (own.includes(jid) || (ready && bots.includes(jid))) continue;
    const [row] = matches(jid);
    const verified = ready && row?.phone && unique(row);
    // An explicit owner PN does not need a group role. Admins and LID aliases need fresh metadata.
    const allowed = ready && (verified ? owners.has(jid) || (admins.has(jid) && admin(row.role)) : !row && owners.has(jid) && pn(jid));
    const dm = verified ? row.phone : jid;
    if (allowed) recipients[dm] = { status: 'uncertain', messageId: generateMessageIDV2(sock.user?.id) };
    else recipients[dm] ??= { status: 'held' };
  }
  return { recipients, subject };
}

async function notifyInvoice(sock, group, id) {
  const draft = (await sewa.get(group))?.activationInvoices?.[id];
  if (draft?.groupJid !== group || draft.recipients !== null || draft.expiresAt <= Date.now()) return;
  const meta = await bounded(() => sock.groupMetadata(group));
  const { recipients, subject } = resolveRecipients(sock, group, meta);
  // Claim all destinations before sending. A crash or missing acknowledgement stays uncertain, not retryable.
  const invoice = await sewa.claimInvoice(group, id, recipients);
  if (!invoice) return;
  const text = [
    'Invoice Aktivasi Sewa', `Ref: ${invoice.ref}`, `Grup: ${subject}`, `Paket: ${invoice.days} hari`,
    `Aktif: ${wib.format(invoice.activatedAt)} WIB`, `Berakhir: ${wib.format(invoice.expiresAt)} WIB`,
    `Status: AKTIF${invoice.kind === 'manual' ? ' — Aktivasi manual' : ''}`
  ].join('\n');
  await Promise.all(Object.entries(recipients).map(async ([jid, { status, messageId }]) => {
    if (status !== 'uncertain' || jid !== privateJid(jid) || !pn(jid)) return;
    const sent = await bounded(() => sock.sendMessage(jid, { text, linkPreview: null }, { messageId }));
    if (sent?.key?.fromMe === true && sent.key.id === messageId && privateJid(sent.key.remoteJid) === jid) {
      await sewa.noteInvoiceRelay(group, id, jid, messageId);
    }
  }));
}

async function recoverManualInvoices(sock) {
  for (const row of await sewa.list()) {
    if (!sewa.isActive(row)) continue;
    for (const [id, record] of Object.entries(row.activationInvoices || {})) {
      if (record.kind === 'manual' && record.recipients === null) await notifyInvoice(sock, row.jid, id);
    }
  }
}

module.exports = { notifyInvoice, recoverManualInvoices };
