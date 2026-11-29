const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const FLAGS = [
  { country: 'indonesia', flag: '🔴⚪🔴 (merah putih)' },
  { country: 'jepang', flag: '⚪🔴⚪ (putih dengan lingkaran merah)' },
  { country: 'cina', flag: '🔴⭐🔴 (merah dengan bintang)' },
  { country: 'malaysia', flag: '🔴⚪🔵🟡 (merah putih biru kuning)' },
  { country: 'singapura', flag: '🔴⚪🔴 (merah putih dengan bulan sabit)' },
  { country: 'thailand', flag: '🔴⚪🔵🔴 (merah putih biru)' },
  { country: 'belanda', flag: '🔴⚪🔵 (merah putih biru horizontal)' },
  { country: 'prancis', flag: '🔵⚪🔴 (biru putih merah vertikal)' },
  { country: 'italia', flag: '🟢⚪🔴 (hijau putih merah vertikal)' },
  { country: 'brazil', flag: '🟢🟡🔵 (hijau kuning biru)' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tebakbendera',
  description: 'Tebak bendera negara dari deskripsi warna',
  usage: '.tebakbendera start | jawab langsung di chat | .tebakbendera stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak bendera dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const f = FLAGS[Math.floor(Math.random() * FLAGS.length)];
      games[id] = f;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== f.country.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu bendera ${f.country} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu bendera ${f.country}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak bendera: ${f.flag} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
