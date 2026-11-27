const { unwrapMessage, getMessageType } = require('./message');

// Pakai media yang menempel di pesan perintah itu sendiri, bukan cuma dari reply.
function getOwnMedia(msg, types) {
  if (!msg?.message || !Array.isArray(types)) return null;
  const message = unwrapMessage(msg.message);
  const type = getMessageType(message);
  if (!types.includes(type)) return null;
  return { key: msg.key, message, type };
}

module.exports = { getOwnMedia };
