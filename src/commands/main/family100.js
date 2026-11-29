const gameAnswers = require('../../lib/game-answers');
const config = require('../../../config');
const { addPoint } = require('./points');

const QUESTIONS = [
  { q: 'Nama buah berwarna merah', a: ['apel', 'strawberry', 'semangka', 'ceri', 'tomat'] },
  { q: 'Nama hewan yang bisa terbang', a: ['burung', 'kelelawar', 'kupu-kupu', 'lebah', 'beo'] },
  { q: 'Nama negara di Asia Tenggara', a: ['indonesia', 'malaysia', 'singapura', 'thailand', 'filipina', 'vietnam', 'brunei', 'laos', 'myanmar', 'kamboja'] },
  { q: 'Nama olahraga pakai bola', a: ['sepak bola', 'bola basket', 'voli', 'futsal', 'bola tangan', 'rugby'] },
  { q: 'Nama warna pelangi', a: ['merah', 'jingga', 'kuning', 'hijau', 'biru', 'nila', 'ungu'] }
];
const games = {};
const timers = {};

module.exports = {
  name: 'family100',
  description: 'Family 100: jawab pertanyaan, cari jawaban yang belum ketebak',
  usage: '.family100 start | jawab langsung di chat | .family100 stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Family 100 dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
      games[id] = { q, found: [], allAnswers: q.a.map(a => a.toLowerCase()) };
      gameAnswers.register(id, (text, sender) => {
        const norm = text.toLowerCase().trim();
        if (!games[id]) return null;
        if (games[id].found.includes(norm)) return '❌ Udah ada yang jawab itu!';
        if (games[id].allAnswers.includes(norm)) {
          games[id].found.push(norm);
          addPoint(id, sender, 5).catch(() => {});
          const remaining = games[id].allAnswers.length - games[id].found.length;
          if (remaining <= 0) { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return `🎉 Benar! Itu jawaban terakhir! (+5 poin)\nSemua jawaban ketebak!`; }
          return `✅ Benar! (+5 poin) Sisa ${remaining} jawaban lagi.`;
        }
        return '❌ Salah! Coba lagi.';
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 60000;
      timers[id] = setTimeout(() => {
        const answers = games[id]?.allAnswers.join(', ') || '';
        delete games[id]; gameAnswers.clear(id);
        sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${answers}` }).catch(() => {});
      }, timeout);
      return sock.sendMessage(id, { text: `Family 100: ${q.q} (${timeout/1000} detik)\nAda ${q.a.length} jawaban. Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
