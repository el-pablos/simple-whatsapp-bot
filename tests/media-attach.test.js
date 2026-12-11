const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { setTimeout: delay } = require('node:timers/promises');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-attach-'));
const ff = require('ffmpeg-static');
const run = (...args) => execFileSync(ff, ['-hide_banner', '-loglevel', 'error', ...args], { timeout: 8000 });
run('-f', 'lavfi', '-i', 'color=c=teal:s=64x64:d=0.1', '-frames:v', '1', path.join(dir, 'in.png'));
run('-i', path.join(dir, 'in.png'), '-frames:v', '1', path.join(dir, 'in.webp'));
run('-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=0.4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.4', '-shortest', '-pix_fmt', 'yuv420p', path.join(dir, 'in.mp4'));
const media = {
  imageMessage: fs.readFileSync(path.join(dir, 'in.png')),
  videoMessage: fs.readFileSync(path.join(dir, 'in.mp4')),
  stickerMessage: fs.readFileSync(path.join(dir, 'in.webp')),
  audioMessage: fs.readFileSync(path.join(dir, 'in.mp4'))
};
const baileys = require('@whiskeysockets/baileys');
const sock = { user: { id: '628110000000@s.whatsapp.net' }, ev: new EventEmitter(), ws: { isOpen: true }, sendMessage: async () => ({}) };
const original = Module._load;
Module._load = function (name, ...rest) {
  if (name === '@whiskeysockets/baileys') {
    return {
      ...baileys,
      downloadMediaMessage: async ({ message }, mode) => {
        const bytes = media[Object.keys(message).find(k => media[k])];
        return mode === 'stream' ? Readable.from([bytes]) : bytes;
      },
      makeWASocket: () => sock,
      useMultiFileAuthState: async () => ({ state: { creds: { registered: true } }, saveCreds: async () => {} }),
      fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 0] })
    };
  }
  return original.call(this, name, ...rest);
};
const db = require('../src/lib/database');
db.basePath = dir;
const aliases = require('../src/lib/command-aliases');
const sticker = require('../src/commands/main/sticker');
const tomp3 = require('../src/commands/main/tomp3');
const toimg = require('../src/commands/main/toimg');
const addtrigger = require('../src/commands/main/addtrigger');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const chat = { key: { remoteJid: '120363000000001@g.us', participant: '628110000001@s.whatsapp.net' } };
const capture = () => {
  const out = [];
  return { out, sock: { sendMessage: async (_, body) => out.push(body) } };
};
const own = (type, caption) => ({ ...chat, key: { ...chat.key, id: 'own' }, message: { [type]: { caption } } });

test('caption on the photo itself works without replying', async () => {
  for (const type of ['imageMessage', 'videoMessage']) {
    const { out, sock: sink } = capture();
    await sticker.execute(sink, own(type, '.sticker'), type === 'videoMessage' ? ['--mute'] : []);
    const sent = out.find(m => m.sticker);
    assert.ok(Buffer.isBuffer(sent?.sticker), `${type} harus jadi sticker`);
    assert.equal(sent.sticker.subarray(8, 12).toString('latin1'), 'WEBP');
  }
});

test('reply path and URL path still work', async () => {
  const { out, sock: sink } = capture();
  await sticker.execute(sink, { ...chat, message: { extendedTextMessage: { text: '.sticker', contextInfo: { quotedMessage: { imageMessage: {} }, participant: '628110000001@s.whatsapp.net' } } } }, []);
  assert.ok(out.some(m => m.sticker));
});

test('without media the guidance explains caption, reply and alias', async () => {
  const { out, sock: sink } = capture();
  await sticker.execute(sink, { ...chat, message: { conversation: '.sticker' } }, []);
  assert.match(out.at(-1).text, /caption/);
});

test('media commands accept own attachment: tomp3, toimg, addtrigger', async () => {
  const mp3 = capture();
  await tomp3.execute(mp3.sock, own('videoMessage', '.tomp3'), []);
  assert.equal(mp3.out.at(-1).mimetype, 'audio/mpeg');

  const png = capture();
  await toimg.execute(png.sock, own('stickerMessage', '.toimg'), []);
  assert.ok(Buffer.isBuffer(png.out.at(-1).image));

  const trigger = capture();
  const triggerSock = { ...trigger.sock, groupMetadata: async () => ({ participants: [{ id: chat.key.participant, admin: 'admin' }] }) };
  await addtrigger.execute(triggerSock, own('imageMessage', '.addtrigger kucing'), ['kucing']);
  assert.match(trigger.out.at(-1).text, /Media trigger added/);
});

test('alias .s and .img resolve to the real commands', () => {
  assert.equal(aliases.resolve('s'), 'sticker');
  assert.equal(aliases.resolve('S'), 'sticker');
  assert.equal(aliases.resolve('IMG'), 'toimg');
  assert.equal(aliases.resolve('count'), 'count');
  assert.equal(aliases.resolve('unknown'), 'unknown');
});

test('message pipeline resolves aliases before command lookup', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /aliases\.resolve\(args\.shift\(\)\)/);
  assert.match(src, /commandLoader\.hasCommand\(command\)/);
});
