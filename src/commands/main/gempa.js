const axios = require('axios');
const BMKG_EARTHQUAKE_API = 'https://data.bmkg.go.id/DataMKG/TEWS';

module.exports = {
  name: 'gempa',
  description: 'Info gempa terkini dari BMKG',
  usage: '.gempa',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    try {
      const res = await axios.get(`${BMKG_EARTHQUAKE_API}/autogempa.json`, { timeout: 10000 });
      const g = res.data?.Infogempa?.gempa;
      if (!g) return sock.sendMessage(jid, { text: 'Data gempa belum tersedia.' }, { quoted: msg });
      const text = [
        `🌋 *Gempa Terkini*`,
        ``,
        `📍 Lokasi: ${g.Wilayah}`,
        `⚖️ Magnitudo: ${g.Magnitude}`,
        `📏 Kedalaman: ${g.Kedalaman}`,
        `🧭 Koordinat: ${g.Coordinates}`,
        `🕐 Waktu: ${g.Tanggal} ${g.Jam}`,
        ``,
        `💡 ${g.Potensi || 'Tidak ada potensi tsunami'}`
      ].join('\n');
      await sock.sendMessage(jid, { text }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(jid, { text: `Gagal ambil data BMKG: ${error.message}` }, { quoted: msg });
    }
  }
};
