const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const SONGS = [
  { lyric: 'Potong bebek angsa, masak di kuali', title: 'potong bebek angsa' },
  { lyric: 'Balonku ada lima, rupa-rupa warnanya', title: 'balonku' },
  { lyric: 'Aku seorang kapiten, mempunyai pedang di saku', title: 'aku seorang kapiten' },
  { lyric: 'Cicak cicak di dinding, diam diam merayap', title: 'cicak di dinding' },
  { lyric: 'Naik delman isi dua, duduk bareng nona', title: 'naik delman' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tebaklagu',
  description: 'Tebak lagu dari lirik',
  usage: '.tebaklagu start | jawab langsung di chat | .tebaklagu stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak lagu dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const s = SONGS[Math.floor(Math.random() * SONGS.length)];
      games[id] = s;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== s.title.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Lagu: ${s.title} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Lagu: ${s.title}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak lagu: "${s.lyric}" (${timeout/1000} detik). Jawab judul lagunya langsung di chat!` }, { quoted: msg });
    }
  }
};
