const axios = require('axios');

module.exports = {
  name: 'lokasi',
  description: 'Cari tempat via OpenStreetMap',
  usage: '.lokasi <nama tempat>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const query = args.join(' ').trim();
    if (!query) {
      return sock.sendMessage(jid, { text: 'Contoh: .lokasi monas jakarta' }, { quoted: msg });
    }
    try {
      const res = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: { q: query, format: 'json', limit: 3, countrycodes: 'id', 'accept-language': 'id,en' },
        headers: { 'User-Agent': 'MoonveilBot/2.0' },
        timeout: 10000
      });
      if (!res.data?.length) {
        return sock.sendMessage(jid, { text: `Tempat "${query}" ga ketemu` }, { quoted: msg });
      }
      let text = `📍 *Hasil pencarian "${query}":*\n\n`;
      for (const p of res.data) {
        const lat = parseFloat(p.lat), lon = parseFloat(p.lon);
        text += `🗺️ ${p.display_name}\n`;
        text += `   https://www.google.com/maps?q=${lat},${lon}\n\n`;
      }
      await sock.sendMessage(jid, { text, location: { degreesLatitude: parseFloat(res.data[0].lat), degreesLongitude: parseFloat(res.data[0].lon) } }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(jid, { text: `Gagal cari lokasi: ${error.message}` }, { quoted: msg });
    }
  }
};
