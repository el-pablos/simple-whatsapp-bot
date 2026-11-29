const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const PUZZLES = [
  { word: 'rumah', clue: 'tempat tinggal manusia' },
  { word: 'sekolah', clue: 'tempat belajar' },
  { word: 'pasar', clue: 'tempat jual beli' },
  { word: 'rumah sakit', clue: 'tempat berobat' },
  { word: 'bandara', clue: 'tempat pesawat lepas landas' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tebakgambar',
  description: 'Tebak gambar dari clue kata',
  usage: '.tebakgambar start | jawab langsung di chat | .tebakgambar stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak gambar dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const p = PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
      games[id] = p;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== p.word.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Jawabannya: ${p.word} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${p.word}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak gambar: clue "${p.clue}" (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
