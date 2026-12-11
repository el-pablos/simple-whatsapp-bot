const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { lookup } = require('node:dns');
const { BlockList } = require('node:net');
const { addAbortSignal } = require('node:stream');
const axios = require('axios');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getQuotedMessage } = require('../../lib/message');
const { getOwnMedia } = require('../../lib/media-input');
const { ffmpeg, probe } = require('../../lib/local-media');
const { sendSoundSticker } = require('../../lib/sound-sticker');

const maxInput = 25 * 1024 * 1024;
const types = ['imageMessage', 'videoMessage'];
const guidance = 'Kirim foto/video dengan caption .sticker atau .s, reply medianya, atau kirim URL gambar. Video dengan audio memakai 5 detik pertama. Tambah --mute untuk stiker tanpa suara.';
const blocked = new BlockList();
for (const [ip, prefix] of [['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8], ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24], ['192.168.0.0',16], ['198.18.0.0',15], ['224.0.0.0',3]]) blocked.addSubnet(ip, prefix);

function publicLookup(host, options, callback) {
  lookup(host, { family: 4 }, (error, address) => {
    if (error) return callback(error);
    if (blocked.check(address)) return callback(new Error('Alamat bukan IP publik'));
    if (options.all) return callback(null, [{address, family: 4}]);
    callback(null, address, 4);
  });
}

function publicImageUrl(input) {
  try {
    const url = new URL(input);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port && /[a-z]/i.test(url.hostname) && !url.hostname.includes(':')) return url.href;
  } catch {}
  return null;
}

async function attached(source) {
  const signal = AbortSignal.timeout(20000);
  const info = source.message[source.type];
  if (Number(info.fileLength) > maxInput) return null;
  if ((info.url || info.directPath) && !info.url?.startsWith('https://mmg.whatsapp.net/') && !info.directPath?.startsWith('/')) {
    throw new Error('Invalid WhatsApp media location');
  }
  const stream = await downloadMediaMessage(source, 'stream', { options: { signal, maxRedirects: 0 } });
  let len = 0;
  const chunks = [];
  for await (const bytes of addAbortSignal(signal, stream)) {
    len += bytes.length;
    if (len > maxInput) return null;
    chunks.push(bytes);
  }
  return Buffer.concat(chunks,len);
}

function imageFormat(bytes) {
  if (bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'png_pipe';
  if (bytes.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'jpeg_pipe';
  if (bytes.toString('latin1',0,4)==='RIFF' && bytes.toString('latin1',8,12)==='WEBP') return 'webp_pipe';
  if (/^GIF8[79]a$/.test(bytes.toString('latin1',0,6))) return 'gif';
  return null;
}

function frameDuration(bytes) {
  if (bytes.toString('latin1',0,4)!=='RIFF' || bytes.toString('latin1',8,12)!=='WEBP') throw new Error('Invalid WebP');
  let duration = 0, frames = 0;
  for (let i=12; i+8<=bytes.length;) {
    const size=bytes.readUInt32LE(i+4);
    if (i+8+size>bytes.length) throw new Error('Incomplete WebP');
    if (size>=16 && bytes.toString('latin1',i,i+4)==='ANMF') { duration += bytes.readUIntLE(i+20,3); frames++; }
    i+=8+size+(size%2);
  }
  return frames>1 ? duration : 0;
}

module.exports = {
  name: 'sticker', description: 'Bikin stiker dari gambar atau video, bisa ikut suara video',
  usage: '.s atau .sticker [--mute] — pakai di caption atau reply foto/video; URL untuk gambar.',
  async execute(sock, msg, args, onFailure) {
    const reply = text => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
    const own = getOwnMedia(msg,types);
    const quoted = getQuotedMessage(msg);
    const source = own || getOwnMedia(quoted,types);
    const urls = args.filter(arg => arg !== '--mute');
    let dir;
    try {
      let bytes;
      if (source) bytes = await attached(source);
      else if (urls.length===1 && publicImageUrl(urls[0])) {
        const res = await axios.get(publicImageUrl(urls[0]), { responseType:'arraybuffer', lookup:publicLookup, proxy:false, maxRedirects:0, timeout:12000, signal:AbortSignal.timeout(15000), maxContentLength:maxInput });
        bytes = Buffer.from(res.data);
      } else return reply(guidance);
      if (!bytes?.length || bytes.length > maxInput) return reply('Media kosong atau lebih dari 25 MiB.');
      const video = source?.type === 'videoMessage';
      const format = video ? (bytes.toString('latin1',4,8)==='ftyp' ? 'mov' : null) : imageFormat(bytes);
      if (!format) return reply(video ? 'Pakai video MP4 biasa.' : 'Pakai gambar PNG, JPEG, WebP, atau GIF.');
      dir = await fs.mkdtemp(join(tmpdir(),'moonveil-sticker-'));
      const input=join(dir,'input'), output=join(dir,'sticker.webp');
      await fs.writeFile(input,bytes);
      const sound = video && !args.includes('--mute') && (await probe(input,format)).streams.some(s => s.codec_type==='audio');
      const sizeLimit = video || format==='gif' ? 500000 : 100000;
      let sticker, duration;
      for (const [fps,quality] of [[15,70],[10,46],[8,28]]) {
        const filter = `${video || format==='gif' ? `fps=${fps},` : ''}scale=512:512:force_original_aspect_ratio=decrease,format=yuva420p,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0`;
        await ffmpeg(input,['-y','-map','0:v:0','-t','5','-vf',filter,'-c:v','libwebp','-threads','1','-q:v',String(quality),'-an','-loop','0','-f','webp',output],format);
        sticker=await fs.readFile(output);
        duration=frameDuration(sticker);
        if(sticker.length<=sizeLimit) break;
      }
      if (sticker.length>sizeLimit) return reply('Stiker melebihi batas ukuran. Coba klip yang lebih pendek.');
      if (!sound) {
        return await sock.sendMessage(msg.key.remoteJid, { sticker, isAnimated: duration>0 }, { quoted:msg });
      }
      if (!duration) return reply('Video terlalu pendek untuk stiker suara. Coba klip minimal 0,2 detik.');
      const audio=join(dir,'sound.ogg');
      await ffmpeg(input,['-map','0:a:0','-vn','-af','apad','-t',String(duration/1000),'-c:a','libopus','-b:a','48k','-ac','1','-ar','48000',audio],format);
      await sendSoundSticker(sock,msg,sticker,await fs.readFile(audio),Math.ceil(duration/1000));
    } catch {
      onFailure?.();
      await sock.sendMessage(msg.key.remoteJid, { text: '❌ Gagal bikin stiker. Coba kirim ulang medianya, atau pakai .s --mute.' });
    } finally {
      if(dir) await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
    }
  }
};
