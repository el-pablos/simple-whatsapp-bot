const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const LYRICS = [
  { lyric: 'Aku ingin begini, aku ingin begitu', song: 'bento' },
  { lyric: 'Dan terakhir ku ingin, kau tetap di sini', song: 'di sini' },
  { lyric: 'Bersamamu waktu terasa berhenti', song: 'berhenti' },
  { lyric: 'Sahabat sejati tak pernah berpaling', song: 'sahabat sejati' },
  { lyric: 'Karena dirimu, aku jadi seperti ini', song: 'dirimu' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebaklirik',
  description: 'Tebak judul lagu dari potongan lirik',
  usage: '.tebaklirik start | jawab langsung di chat | .tebaklirik stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak lirik dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const l = LYRICS[Math.floor(Math.random() * LYRICS.length)];
      games[id] = l;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== l.song.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Lagu: ${l.song} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Lagu: ${l.song}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak lirik: "${l.lyric}" (${timeout/1000} detik). Jawab judul lagunya langsung di chat!` }, { quoted: msg });
    }
  }
};
