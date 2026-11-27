const games = {};
const config = require('../../../config');
const { addPoint } = require('./points');
const gameAnswers = require('../../lib/game-answers');
const timers = {};

function randomProblem() {
  const a = Math.floor(Math.random() * 50) + 1;
  const b = Math.floor(Math.random() * 50) + 1;
  const op = ['+', '-', '*'][Math.floor(Math.random() * 3)];
  const q = `${a} ${op} ${b}`;
  const answer = op === '+' ? a + b : op === '-' ? a - b : a * b;
  return { q, a: answer.toString() };
}

function normalize(text) {
  return String(text || '').replace(/[^0-9-]/g, '');
}

module.exports = {
  name: 'math',
  description: 'Math Challenge: jawab soal matematika langsung di chat',
  usage: '.math start | jawab langsung di chat | .math stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') {
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      return sock.sendMessage(id, { text: 'Math challenge dibatalkan.' }, { quoted: msg });
    }
    if (!games[id] || args[0] === 'start') {
      games[id] = randomProblem();
      gameAnswers.register(id, (text, sender) => {
        if (normalize(text) !== games[id].a) return '❌ Salah! Coba lagi.';
        const q = games[id].q;
        const answer = games[id].a;
        delete games[id];
        gameAnswers.clear(id);
        if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, config.games.quiz.pointsForCorrect).catch(() => {});
        return `Benar! 🎉 @${sender.split('@')[0]} (+${config.games.quiz.pointsForCorrect} poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const answer = games[id].a;
      timers[id] = setTimeout(() => {
        delete games[id];
        gameAnswers.clear(id);
        sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: *${answer}*` }).catch(() => {});
      }, config.games.quiz.timeout);
      return sock.sendMessage(id, {
        text: `Soal: ${games[id].q} = ? (${config.games.quiz.timeout / 1000} detik)\nJawab langsung di chat, gak perlu pakai command.`,
        mentions: []
      }, { quoted: msg });
    }

    if (!games[id]) return sock.sendMessage(id, { text: 'Ketik .math start untuk mulai.' }, { quoted: msg });
    const answer = normalize(args.join(' '));
    if (!answer) return sock.sendMessage(id, { text: 'Masukkan jawaban, atau ketik langsung di chat.' }, { quoted: msg });
    if (answer === games[id].a) {
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      await addPoint(id, msg.key.participant || msg.key.remoteJid, config.games.quiz.pointsForCorrect);
      return sock.sendMessage(id, { text: `Benar! 🎉 (+${config.games.quiz.pointsForCorrect} poin)` }, { quoted: msg });
    }
    return sock.sendMessage(id, { text: 'Salah! Coba lagi.' }, { quoted: msg });
  }
};
