const config = require('../../../config');
const { addPoint } = require('./points');
const gameAnswers = require('../../lib/game-answers');

const questions = [
  { q: 'Ibukota Indonesia?', a: 'jakarta' },
  { q: '2 + 2 = ?', a: '4' },
  { q: 'Warna bendera Jepang?', a: 'putih merah' },
  { q: 'Siapa penemu lampu?', a: 'thomas edison' },
  { q: 'Planet terbesar di tata surya?', a: 'jupiter' }
];
const games = {};
const timers = {};

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
}

module.exports = {
  name: 'quiz',
  description: 'Quiz/Trivia: jawab langsung di chat atau pakai .quiz <jawaban>',
  usage: '.quiz start | jawab langsung di chat',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') {
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      return sock.sendMessage(id, { text: 'Quiz dibatalkan.' }, { quoted: msg });
    }
    if (!games[id] || args[0] === 'start') {
      const q = questions[Math.floor(Math.random() * questions.length)];
      games[id] = q;
      const sessionId = gameAnswers.register(id, async (text, sender) => {
        if (normalize(text) !== normalize(q.a)) return '❌ Salah! Coba lagi.';
        delete games[id];
        gameAnswers.clear(id, sessionId);
        if (timers[id]) clearTimeout(timers[id]);
        await addPoint(id, sender, config.games.quiz.pointsForCorrect, { txId: `quiz-${id}-${sender}-${Date.now()}` });
        return `Benar! 🎉 @${sender.split('@')[0]} (+${config.games.quiz.pointsForCorrect} poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      timers[id] = setTimeout(() => {
        delete games[id];
        gameAnswers.clear(id, sessionId);
        sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya *${q.a.toUpperCase()}*` }).catch(() => {});
      }, config.games.quiz.timeout);
      return sock.sendMessage(id, {
        text: `Quiz: ${q.q} (${config.games.quiz.timeout / 1000} detik)\nJawab langsung di chat, gak perlu pakai command.`,
        mentions: []
      }, { quoted: msg });
    }

    const answer = normalize(args.join(' '));
    if (!answer) return sock.sendMessage(id, { text: 'Masukkan jawaban, atau ketik langsung di chat.' }, { quoted: msg });
    if (answer === normalize(games[id].a)) {
      const q = games[id];
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      await addPoint(id, msg.key.participant || msg.key.remoteJid, config.games.quiz.pointsForCorrect, { exp: true, txId: `quiz-${id}-${msg.key.id}` });
      return sock.sendMessage(id, { text: `Benar! 🎉 (+${config.games.quiz.pointsForCorrect} poin)` }, { quoted: msg });
    }
    return sock.sendMessage(id, { text: 'Salah! Coba lagi.' }, { quoted: msg });
  }
};
