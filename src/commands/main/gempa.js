const axios = require('axios');
const { parseDayMonth } = require('../../lib/calendar');
// Endpoint dan arti kolom Potensi: https://data.bmkg.go.id/gempabumi/
const URL = 'https://www.bmkg.go.id/publik/gempa';

function field(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return /^(?:-|null|undefined|n\/a)$/i.test(text) ? '' : text;
}

function formatQuake(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return 'Data gempa BMKG belum tersedia.';
  const location = field(g.Wilayah), potential = field(g.Potensi);
  const magnitude = typeof g.Magnitude === 'number' ? String(g.Magnitude) : field(g.Magnitude);
  const mag = /^-?\d+(?:\.\d+)?$/.test(magnitude) && Number.isFinite(Number(magnitude)) && magnitude;
  const depth = field(g.Kedalaman).match(/^\d+(?:\.\d+)?\s*km$/i)?.[0];
  const coords = field(g.Coordinates).match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  const point = coords && Math.abs(Number(coords[1])) <= 90 && Math.abs(Number(coords[2])) <= 180 && coords[0];
  const date = field(g.Tanggal).match(/^(\d{1,2})[ /]([a-z]+|\d{1,2})[ /](\d{4})$/i);
  const day = date && parseDayMonth(date[1], date[2], Number(date[3])) && date[0];
  const time = field(g.Jam).match(/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d WIB$/)?.[0];
  if (![location, mag, depth, point, day, time, potential].some(Boolean)) return 'Data gempa BMKG belum tersedia.';
  const missing = 'Tidak tersedia';
  return [
    '🌋 *Gempa Terkini* (BMKG)', '',
    `📍 Lokasi: ${location || missing}`, `⚖️ Magnitudo: ${mag || missing}`, `📏 Kedalaman: ${depth || missing}`,
    `🧭 Koordinat: ${point || missing}`, `🕐 Waktu: ${[day, time].filter(Boolean).join(' ') || missing}`, '',
    `💡 ${potential || 'Informasi potensi tsunami belum tersedia dari BMKG.'}`
  ].join('\n');
}

module.exports = {
  name: 'gempa',
  description: 'Info gempa terkini dari BMKG',
  usage: '.gempa',
  async execute(sock, msg, _args, onFailure) {
    let text;
    try {
      const { data } = await axios.get(URL, { timeout: 10000 });
      text = formatQuake(data?.Infogempa?.gempa);
    } catch {
      onFailure?.();
      text = 'Gagal mengambil data BMKG. Coba lagi nanti.';
    }
    return sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  }
};
