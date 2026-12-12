const https = require('node:https');
const { createDecipheriv, createHmac, createHash, timingSafeEqual } = require('node:crypto');
const { spawn } = require('node:child_process');
const { addAbortSignal } = require('node:stream');
const { getMediaKeys } = require('@whiskeysockets/baileys');
const ffmpeg = require('ffmpeg-static');
const { fail, MAX_PROOF } = require('./rental-orders');

function ownProof(raw) {
  for (let depth = 0; raw && depth < 5; depth++) {
    if (Object.keys(raw).some(k => /^viewOnce|^editedMessage$|^protocolMessage$/.test(k) && raw[k])) return null;
    const media = raw.imageMessage || raw.documentMessage;
    if (media) return media.viewOnce ? null : { media, type: raw.imageMessage ? 'image' : 'document' };
    raw = raw.ephemeralMessage?.message || raw.documentWithCaptionMessage?.message;
  }
  return null;
}
function mediaUrl({ directPath, url }) {
  const host = 'https://mmg.whatsapp.net';
  if (typeof directPath === 'string' && /^\/[A-Za-z0-9][^\s\\#]{0,2047}$/.test(directPath)) return new URL(host + directPath);
  if (typeof url !== 'string' || !url.startsWith(host + '/') || url.length > 2048 || /[\s\\#]/.test(url)) fail('INVALID_PROOF');
  const target = new URL(url);
  if (target.origin !== host) fail('INVALID_PROOF');
  return target;
}
async function ciphertext(url, controller) {
  const response = await new Promise((resolve, reject) => {
    const request = https.get(url, { signal: controller.signal, agent: false }, resolve);
    request.once('error', reject);
  });
  if (response.statusCode !== 200) { response.destroy(); fail('INVALID_PROOF'); }
  const chunks = [];
  let size = 0;
  for await (const chunk of addAbortSignal(controller.signal, response)) {
    size += chunk.length;
    if (size > MAX_PROOF + 26) { controller.abort(); fail('INVALID_PROOF'); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
function decode(mime, bytes, signal) {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const valid = mime === 'image/png' && bytes.length >= 45 && bytes.subarray(0, 8).equals(png) && bytes.subarray(12, 16).toString() === 'IHDR' && bytes.subarray(-8, -4).toString() === 'IEND' ? 'png_pipe'
    : mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217 ? 'jpeg_pipe'
    : mime === 'image/webp' && bytes.length >= 20 && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' && bytes.readUInt32LE(4) === bytes.length - 8 ? 'webp_pipe' : null;
  if (!ffmpeg || !valid) fail('INVALID_PROOF');
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-v', 'error', '-xerror', '-protocol_whitelist', 'pipe',
      '-threads', '1', '-max_pixels', '16000000', '-err_detect', 'explode', '-f', valid, '-i', 'pipe:0', '-map', '0:v:0', '-frames:v', '1', '-f', 'null', '-'],
    { signal, killSignal: 'SIGKILL', stdio: ['pipe', 'ignore', 'ignore'] });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('Gambar rusak.')));
    child.stdin.on('error', reject);
    child.stdin.end(bytes);
  });
}
const digest = bytes => createHash('sha256').update(bytes).digest();
function equal(actual, expected) {
  return expected instanceof Uint8Array && expected.length === actual.length && timingSafeEqual(actual, expected);
}
async function readProofMedia(media, type, timeout = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    if (!['image', 'document'].includes(type) || media.mediaKey?.length !== 32 || Number(media.fileLength || 0) > MAX_PROOF) fail('INVALID_PROOF');
    const url = mediaUrl(media);
    const wire = await ciphertext(url, controller);
    if (wire.length < 26 || !equal(digest(wire), media.fileEncSha256)) fail('INVALID_PROOF');
    const { iv, cipherKey, macKey } = await getMediaKeys(media.mediaKey, type);
    const enc = wire.subarray(0, -10);
    const mac = createHmac('sha256', macKey).update(iv).update(enc).digest().subarray(0, 10);
    if (!equal(mac, wire.subarray(-10))) fail('INVALID_PROOF');
    const decipher = createDecipheriv('aes-256-cbc', cipherKey, iv);
    const bytes = Buffer.concat([decipher.update(enc), decipher.final()]);
    if (!bytes.length || bytes.length > MAX_PROOF || !equal(digest(bytes), media.fileSha256)) fail('INVALID_PROOF');
    await decode(media.mimetype, bytes, controller.signal);
    return bytes;
  } catch { fail('INVALID_PROOF'); }
  finally { clearTimeout(timer); controller.abort(); }
}
module.exports = { ownProof, readProofMedia };
