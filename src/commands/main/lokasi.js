const axios = require('axios');
const cache = new Map();
let nextRequest = 0;

module.exports = {
  name: 'lokasi', description: 'Cari tempat di Indonesia lewat OpenStreetMap', usage: '.lokasi <tempat umum>',
  async execute(sock, msg, args, onFailure) {
    const reply = text => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
    const query = args.join(' ').trim();
    if (!query || query.length > 160) return reply('Contoh: .lokasi monas jakarta (nama tempat umum, maksimal 160 karakter).');
    const key = query.toLowerCase();
    const now = Date.now();
    const cached = cache.get(key);
    if (cached?.until > now) return reply(cached.text);
    if (now < nextRequest) return reply('Pencarian sedang sibuk. Coba sebentar lagi.');
    nextRequest = now + 1100;
    let text;
    try {
      const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: { q: query, format: 'jsonv2', limit: 3, countrycodes: 'id', 'accept-language': 'id,en' },
        headers: { 'User-Agent': 'MoonveilBot/2.0 (+https://github.com/el-pablos/simple-whatsapp-bot)' },
        timeout: 8000, maxContentLength: 65536
      });
      if (!Array.isArray(data)) throw new Error('format');
      const results = [];
      for (const p of data.slice(0, 3)) {
        if (!p || !['lat', 'lon'].every(k => typeof p[k] === 'string' && p[k].trim())) continue;
        const lat = Number(p.lat), lon = Number(p.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || typeof p.display_name !== 'string' || !p.display_name.trim()) continue;
        results.push(`${p.display_name.slice(0, 250)}\nhttps://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`);
      }
      if (data.length && !results.length) throw new Error('koordinat');
      text = results.length ? `${results.join('\n\n')}\n\n© OpenStreetMap contributors` : `Tempat “${query}” nggak ketemu di Indonesia.`;
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(key, { text, until: now + 3600000 });
    } catch {
      onFailure?.();
      text = 'Pencarian tempat belum tersedia. Coba lagi nanti.';
    }
    return reply(text);
  }
};
