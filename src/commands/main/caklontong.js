const gameAnswers = require('../../lib/game-answers');
const config = require('../../../config');
const { addPoint } = require('./points');

const QUESTIONS = [
  { q: 'Kenapa kucing suka tidur di atas keyboard?', a: 'karena mau ngetik tikus', clue: 'hewan + komputer' },
  { q: 'Apa yang bikin gedung makin tinggi tapi gak pernah pindah?', a: 'fondasi', clue: 'bagian bawah' },
  { q: 'Kenapa bebek punya kaki datar?', a: 'karena kalo punya kaki runcing bakal tenggelom', clue: 'fungsi kaki' },
  { q: 'Apa yang kamu punya tapi orang lain pakai lebih sering?', a: 'nama', clue: 'identitas' },
  { q: 'Kenapa polisi pakai baju biru?', a: 'biar gak kelihatan kalau ngumpat', clue: 'warna seragam' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'caklontong',
  description: 'Cak Lontong: tebak jawaban lucu dari pertanyaan jebakan',
  usage: '.caklontong start | jawab langsung di chat | .caklontong stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Cak Lontong dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
      games[id] = q;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== q.a.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 5).catch(() => {});
        return `🎉 Benar! Jawabannya: ${q.a} (+5 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 60000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${q.a}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Cak Lontong: ${q.q}\nClue: ${q.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
