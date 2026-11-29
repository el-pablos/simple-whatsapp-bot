const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const FLAGS = [
  { flag: '🔴⚪🔴 (merah putih)', answer: 'indonesia' },
  { flag: '🔵🔴⚪ (biru merah putih vertikal)', answer: 'prancis' },
  { flag: '🟢⚪🔴 (hijau putih merah vertikal)', answer: 'italia' },
  { flag: '🔴⚪🔵 (merah putih biru horizontal)', answer: 'belanda' },
  { flag: '🟢🟡🔵 (hijau kuning biru)', answer: 'brazil' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakbendera2',
  description: 'Tebak bendera negara dari emoji warna',
  usage: '.tebakbendera2 start | jawab langsung di chat | .tebakbendera2 stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak bendera dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const f = FLAGS[Math.floor(Math.random() * FLAGS.length)];
      games[id] = f;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== f.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu bendera ${f.answer} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 30000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${f.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak bendera: ${f.flag} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
