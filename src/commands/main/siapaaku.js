const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const PUZZLES = [
  { clue: 'Aku adalah presiden pertama Indonesia.', answer: 'soekarno' },
  { clue: 'Aku menemukan telepon.', answer: 'alexander graham bell' },
  { clue: 'Aku adalah pahlawan dari Aceh yang melawan Belanda.', answer: 'cut nyak dhien' },
  { clue: 'Aku menemukan bola lampu.', answer: 'thomas edison' },
  { clue: 'Aku adalah tokoh yang merumuskan Pancasila.', answer: 'soekarno' },
  { clue: 'Aku adalah penulis kitab Sutasoma (tersohor dengan Kakawin).', answer: 'tantular' },
  { clue: 'Aku adalah bapak kemerdekaan Bangladesh.', answer: 'sheikh mujibur rahman' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'siapaaku',
  description: 'Siapa Aku: tebak tokoh dari deskripsi',
  usage: '.siapaaku start | jawab langsung di chat | .siapaaku stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Siapa Aku dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const p = PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
      games[id] = p;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== p.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu ${p.answer} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${p.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Siapa Aku: ${p.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
