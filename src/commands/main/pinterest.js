const axios = require('axios');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { probe, ffmpeg } = require('../../lib/local-media');

const limit = 32 * 1024 * 1024;
const pinHost = /^(?:(?:www|id|uk|fr|de|es|jp|au|ca|in|br|mx)\.)?pinterest\.(?:com|id|ca|de|fr|es|jp|co\.uk|com\.au|com\.mx|co\.in)$/;
const usage = '.pinterest <link Pin publik> — foto atau video, dengan audio kalau sumbernya punya.';

function https(input) {
  try {
    const u = new URL(input);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port) return u;
  } catch {}
  return null;
}

function pin(input) {
  const url = https(input);
  if (!url) return null;
  if (url.hostname === 'pin.it' && /^\/[a-z0-9]{1,32}\/?$/i.test(url.pathname)) return { short: url.origin + url.pathname };
  const id = pinHost.test(url.hostname) && /^\/pin\/(?:[a-z0-9_-]{1,240}--)?(\d{1,25})(?:\/sent)?\/?$/i.exec(url.pathname)?.[1];
  return id ? { id } : null;
}

async function expand(short, request) {
  let next = short;
  for (let hop = 0; hop < 4; hop++) {
    const { headers } = await axios.get(next, { ...request, maxContentLength: 65536, validateStatus: s => s >= 300 && s < 400 });
    if (!headers.location) return null;
    const target = https(new URL(headers.location, next).href);
    if (!target) return null;
    const parsed = pin(target.href);
    if (parsed?.id) return parsed.id;
    if (parsed?.short) next = parsed.short;
    else if (target.hostname === 'api.pinterest.com' && /^\/url_shortener\/[a-z0-9]{1,32}\/redirect\/?$/i.test(target.pathname)) next = target.origin + target.pathname;
    else return null;
  }
  return null;
}

function cdn(raw, video) {
  const url = https(raw);
  if (!url || !(video ? /^v[0-9]+\.pinimg\.com$/.test(url.hostname) : url.hostname === 'i.pinimg.com')) return null;
  return (video ? /\.(?:mp4|m3u8|cmfv|cmfa|m4s)$/i : /\.(?:jpe?g|png|webp)$/i).test(url.pathname) ? url.href : null;
}

function items(row) {
  const pages = row.story_pin_data?.pages;
  // shortcut: one public Pin; return up to four distinct slides, not a whole board.
  const blocks = Array.isArray(pages) ? pages.slice(0, 8).flatMap(p => Array.isArray(p?.blocks) ? p.blocks.slice(0, 8) : []) : [];
  const slides = blocks.filter(b => b?.video?.video_list || b?.image?.images || b?.image?.url);
  const entries = slides.length ? slides.map(b => ({ videos: b.video?.video_list, images: b.image?.images, image: b.image?.url })) :
    [{ videos: row.videos?.video_list, images: row.images }];
  return entries.slice(0, 4).map(x => {
    if (x.videos && Object.keys(x.videos).length) {
      const urls = Object.values(x.videos).sort((a,b) => Number(b?.width || 0)-Number(a?.width || 0)).map(v => cdn(v?.url, true)).filter(u => u && /\.(?:mp4|m3u8)$/i.test(new URL(u).pathname));
      return { videos: [...new Set(urls)] };
    }
    return { image: cdn(x.images?.orig?.url || x.images?.['736x']?.url || x.image, false) };
  });
}

async function download(url, cap, request) {
  if (cap <= 0) throw new Error('Batas ukuran media');
  const { data, headers } = await axios.get(url, { ...request, responseType: 'arraybuffer', maxContentLength: cap });
  const bytes = Buffer.from(data);
  if (!bytes.length || bytes.length > cap) throw new Error('Batas ukuran media');
  return { bytes, mime: headers['content-type']?.split(';', 1)[0].trim().toLowerCase() };
}

const hlsUrl = url => /\.m3u8$/i.test(new URL(url).pathname);
const mediaUrl = (base, raw) => raw && cdn(new URL(raw, base).href, true);
const attr = (line,key) => new RegExp(`(?:^|[:,])${key}="([^"]+)"`).exec(line)?.[1];

async function playlist(url, request) {
  const { data } = await axios.get(url, { ...request, responseType: 'text', maxContentLength: 131072 });
  const lines = data.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U' || lines.some(s => /^#EXT-X-(?:SESSION-)?KEY:(?!METHOD=NONE$)/.test(s))) throw new Error('Unsupported playlist');
  return lines;
}

// shortcut: Pinterest VOD uses one fragmented MP4 per track. We don't hand
// remote playlists to FFmpeg or support live, encrypted, or multi-file HLS.
async function track(url, file, cap, request) {
  if (!url || !hlsUrl(url)) throw new Error('Invalid track URL');
  const lines = await playlist(url, request);
  const init = mediaUrl(url, attr(lines.find(l => l.startsWith('#EXT-X-MAP:')) || '', 'URI'));
  const segments = lines.filter(l => !l.startsWith('#'));
  if (!init || hlsUrl(init) || !segments.length || !lines.includes('#EXT-X-ENDLIST') || segments.some(s => mediaUrl(url,s) !== init)) throw new Error('Unsupported tracks');
  const { bytes } = await download(init,cap,request);
  await fs.writeFile(file,bytes);
  return bytes.length;
}

async function hlsPayload(master, dir, request) {
  const lines = await playlist(master,request);
  const renditions = lines.flatMap((s,i) => s.startsWith('#EXT-X-STREAM-INF:') && lines[i+1] && !lines[i+1].startsWith('#') ? [{
    url: mediaUrl(master,lines[i+1]), audio: attr(s,'AUDIO'), bitrate: Number(/\bBANDWIDTH=(\d+)/.exec(s)?.[1] || Infinity)
  }] : []).filter(x => x.url && hlsUrl(x.url));
  const variant = renditions.filter(x => x.bitrate <= 2400000).sort((a,b) => b.bitrate-a.bitrate)[0] || renditions.sort((a,b) => a.bitrate-b.bitrate)[0];
  const video = join(dir,'video-track.mp4'), audio = join(dir,'audio-track.mp4'), output = join(dir,'combined.mp4');
  const used = await track(variant?.url || master,video,limit,request);
  const source = lines.find(s => s.startsWith('#EXT-X-MEDIA:TYPE=AUDIO,') && attr(s,'GROUP-ID') === variant?.audio);
  if (variant?.audio && !source) throw new Error('Missing audio track');
  if (source) {
    await track(mediaUrl(master,attr(source,'URI')),audio,limit-used,request);
  }
  await ffmpeg(video,[...(source ? ['-protocol_whitelist','file','-f','mov','-i',audio] : []),'-map','0:v:0','-map',source?'1:a:0':'0:a:0?','-c','copy','-movflags','+faststart',output],'mov');
  if ((await fs.stat(output)).size > limit) throw new Error('Video too large');
  const { streams } = await probe(output,'mov');
  if (!streams.some(s => s.codec_type==='video')) throw new Error('Video track missing');
  const hasAudio = streams.some(s => s.codec_type==='audio');
  return { video:await fs.readFile(output), mimetype:'video/mp4', ...(hasAudio ? {} : { caption:'Versi video yang tersedia tidak punya track audio.' }) };
}

async function videoPayload(urls, request) {
  if (!urls.length) return null;
  const dir = await fs.mkdtemp(join(tmpdir(), 'moonveil-pin-'));
  const file = join(dir, 'pin.mp4');
  let silent;
  try {
    for (const url of urls.filter(u => !hlsUrl(u)).slice(0, 3)) {
      if (request.signal.aborted) break;
      try {
        const { bytes, mime } = await download(url, limit, request);
        if (!['video/mp4', 'application/octet-stream'].includes(mime) || bytes.toString('latin1', 4, 8) !== 'ftyp') continue;
        await fs.writeFile(file, bytes);
        const info = await probe(file,'mov');
        if (!info.streams.some(s => s.codec_type === 'video')) continue;
        const payload = { video: bytes, mimetype: 'video/mp4' };
        if (info.streams.some(s => s.codec_type === 'audio')) return payload;
        silent ||= payload;
      } catch { /* Try the next direct rendition. */ }
    }
    if (!request.signal.aborted) {
      const master = urls.find(hlsUrl);
      if (master) {
        try {
          const payload = await hlsPayload(master, dir, request);
          if (payload && !payload.caption) return payload;
          silent ||= payload;
        } catch { /* Keep a verified direct rendition if the playlist fails. */ }
      }
    }
    if (silent) silent.caption = 'Versi video yang bisa diunduh dari Pin ini tidak punya track audio.';
    return silent;
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

module.exports = {
  name: 'pinterest', description: 'Unduh foto atau video Pin publik beserta audio sumbernya', usage,
  async execute(sock, msg, args, onFailure) {
    const reply = body => sock.sendMessage(msg.key.remoteJid, body, { quoted: msg });
    const parsed = args.length === 1 && pin(args[0]);
    if (!parsed) return reply({ text: usage });
    const request = { signal: AbortSignal.timeout(45000), timeout: 12000, maxRedirects: 0 };
    let entries;
    try {
      const id = parsed.id || await expand(parsed.short, request);
      if (!id) return reply({ text: 'Link pendek tidak mengarah ke Pin publik.' });
      const { data } = await axios.get('https://www.pinterest.com/resource/PinResource/get/', {
        ...request, maxContentLength: 2 * 1024 * 1024,
        headers: { 'X-Pinterest-PWS-Handler': 'www/[username].js' },
        params: { data: JSON.stringify({ options: { field_set_key: 'unauth_react_main_pin', id } }) }
      });
      const row = data?.resource_response?.data;
      if (row?.id !== id) return reply({ text: 'Pin tidak tersedia tanpa login.' });
      entries = items(row);
    } catch {
      onFailure?.();
      return reply({ text: 'Gagal membuka Pin publik. Coba lagi nanti.' });
    }
    let sent = 0;
    for (const entry of entries) {
      if (request.signal.aborted) break;
      try {
        let body;
        if (entry.videos) body = await videoPayload(entry.videos, request);
        else if (entry.image) {
          const { bytes, mime } = await download(entry.image, 8 * 1024 * 1024, request);
          if ((mime === 'image/jpeg' && bytes.subarray(0,3).equals(Buffer.from([255,216,255]))) ||
              (mime === 'image/png' && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) ||
              (mime === 'image/webp' && bytes.toString('latin1',0,4)==='RIFF' && bytes.toString('latin1',8,12)==='WEBP')) body = { image: bytes, mimetype: mime };
        }
        if (body) { await reply(body); sent++; }
      } catch { onFailure?.(); }
    }
    if (!sent) return reply({ text: 'Media tidak bisa diunduh. Perlu foto atau video yang dapat diunduh dari Pin publik (video maksimal 32 MiB). Pin video tidak diganti dengan thumbnail.' });
    if (sent < entries.length) return reply({ text: `Terkirim ${sent} dari ${entries.length} media yang dicoba.` });
  }
};
