const fs = require('node:fs/promises');
const { createHmac } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { proto, getMediaKeys, prepareWAMessageMedia, generateWAMessageFromContent } = require('@whiskeysockets/baileys');

const audioType = 'audio/ogg; codecs=opus';
const wraps = new WeakMap();
const sent = new Map();
let installed = false;

function install() {
  if (installed) return;
  const encode = proto.Message.encode;
  // Baileys #2932: keep stickerMessage for the relay's mediatype, but put it
  // in the sound wrapper on the wire. Only stickers made here are marked.
  proto.Message.encode = function (message, writer) {
    const wrapper = message?.stickerMessage && wraps.get(message.stickerMessage);
    if (!wrapper) return encode.call(this, message, writer);
    const { stickerMessage, ...rest } = message;
    return encode.call(this, rest, writer).uint32((134 << 3) | 2).bytes(wrapper);
  };
  installed = true;
}

function getSoundSticker({ remoteJid, id, fromMe } = {}) {
  if (!fromMe) return undefined;
  const key = `${remoteJid}:${id}`;
  const item = sent.get(key);
  if (!item || item.expires <= Date.now()) { sent.delete(key); return undefined; }
  return item.message;
}

async function sendSoundSticker(sock, msg, sticker, audio, seconds) {
  const jid = msg.key.remoteJid;
  let encrypted;
  const upload = async (file, options) => {
    // Baileys 6.7.24 starts upload before waiting for the encrypted file to flush.
    const length = options.mediaType === 'audio' ? audio.length : sticker.length;
    const expected = (Math.floor(length / 16) + 1) * 16 + 10;
    for (let n = 0; (await fs.stat(file)).size !== expected; n++) {
      if (n === 50) throw new Error('Incomplete encrypted sticker media');
      await delay(10);
    }
    if (options.mediaType === 'audio') encrypted = (await fs.readFile(file)).subarray(0, -10);
    return sock.waUploadToServer(file, options);
  };
  const opts = { upload, mediaUploadTimeoutMs: 12000 };
  const [{ stickerMessage }, { audioMessage }] = await Promise.all([
    prepareWAMessageMedia({ sticker, isAnimated: true, width: 512, height: 512 }, opts),
    prepareWAMessageMedia({ audio, mimetype: audioType, seconds, ptt: false }, opts)
  ]);
  const { iv, macKey } = await getMediaKeys(audioMessage.mediaKey, 'audio');
  const sidecar = [];
  for (let offset = 0; offset < encrypted.length; offset += 65536) {
    const previous = offset ? encrypted.subarray(offset - 16, offset) : iv;
    sidecar.push(createHmac('sha256', macKey).update(previous).update(encrypted.subarray(offset, offset + 65536)).digest().subarray(0, 10));
  }
  audioMessage.streamingSidecar = Buffer.concat(sidecar);
  const { key, message } = generateWAMessageFromContent(jid, { stickerMessage }, { quoted: msg, userJid: (jid.endsWith('@lid') && sock.user.lid) || sock.user.id });
  const visual = proto.Message.StickerMessage.encode(message.stickerMessage).uint32(24 << 3).uint32(0)
    .uint32((26 << 3) | 2).bytes(proto.Message.AudioMessage.encode(audioMessage).finish()).finish();
  const writer = proto.Message.encode({});
  const wrapper = writer.uint32(10).fork().uint32((26 << 3) | 2).bytes(visual).ldelim().finish();
  install();
  wraps.set(message.stickerMessage, wrapper);
  // shortcut: RAM-only retry cache; expand only if retry traffic needs more than 64 entries.
  if (sent.size >= 64) sent.delete(sent.keys().next().value);
  const cacheKey = `${jid}:${key.id}`;
  sent.set(cacheKey, { message, expires: Date.now() + 15 * 60000 });
  try { await sock.relayMessage(jid, message, { messageId: key.id }); }
  catch (err) { sent.delete(cacheKey); throw err; }
}

module.exports = { sendSoundSticker, getSoundSticker };
