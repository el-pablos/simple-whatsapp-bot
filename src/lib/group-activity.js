const db = require('./database');
const config = require('../../config');
const { isGroup, normalizeJid } = require('./permissions');
const { getMessageText } = require('./message');

const REPLAY_LIMIT = 512;
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
const CONTENT = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage', 'locationMessage', 'contactMessage', 'contactsArrayMessage', 'pollCreationMessage', 'pollCreationMessageV2', 'pollCreationMessageV3'];

function isCountable(message) {
  for (let depth = 0; depth <= 5 && message; depth++) {
    if (message.protocolMessage || message.editedMessage || message.reactionMessage) return false;
    const wrapped = WRAPPERS.find(key => message[key]);
    if (wrapped) {
      message = message[wrapped].message;
      continue;
    }
    const text = getMessageText(message).trim();
    return !text.startsWith(config.commandPrefix) && (
      CONTENT.some(key => message[key]) || Boolean(text && (message.conversation || message.extendedTextMessage))
    );
  }
  return false;
}

function memberId(value) {
  const jid = normalizeJid(value);
  return /^\d+@(?:s\.whatsapp\.net|lid)$/.test(jid) ? jid : '';
}

async function record(msg, type) {
  const key = msg?.key;
  if (type !== 'notify' || !isGroup(key?.remoteJid) || key.fromMe || !isCountable(msg.message)) return false;
  if (typeof key.id !== 'string' || !key.id || key.id.length > 128) return false;
  const sender = memberId(key.participant);
  if (!sender) return false;
  const data = await db.load('messageCounts');
  const group = data[key.remoteJid] ||= { counts: {}, aliases: {}, recent: [] };
  if (group.recent.includes(key.id)) return false;

  const aliases = [sender, key.participantPn, key.participantLid, key.participantAlt].map(memberId);
  const pn = aliases.find(jid => jid.endsWith('@s.whatsapp.net'));
  const lid = aliases.find(jid => jid.endsWith('@lid'));
  if (pn && lid && (!group.aliases[lid] || group.aliases[lid] === pn)) {
    group.aliases[lid] = pn;
    if (group.counts[lid]) {
      group.counts[pn] = (group.counts[pn] || 0) + group.counts[lid];
      delete group.counts[lid];
    }
  }
  const target = group.aliases[sender] || sender;
  group.counts[target] = (group.counts[target] || 0) + 1;
  // Simpan ID pesan terakhir biar pengiriman ulang dari WhatsApp gak kehitung dua kali.
  group.recent.push(key.id);
  if (group.recent.length > REPLAY_LIMIT) group.recent.shift();
  db.save('messageCounts', data);
  return true;
}

async function forMember(jid, sender) {
  const group = (await db.load('messageCounts'))[jid];
  const id = memberId(sender);
  return group?.counts[group.aliases[id] || id] || 0;
}

async function forGroup(jid) {
  const group = (await db.load('messageCounts'))[jid];
  const lids = new Map(Object.entries(group?.aliases || {}).map(([lid, pn]) => [pn, lid]));
  // Prefer the group's LID for mentions instead of printing its mapped phone number.
  return Object.entries(group?.counts || {})
    .map(([id, n]) => [lids.get(id) || id, n])
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

module.exports = { record, forMember, forGroup };
