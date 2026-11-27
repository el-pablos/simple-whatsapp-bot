const words = ['komputer', 'program', 'javascript', 'whatsapp', 'modular', 'teknologi', 'internet', 'database', 'aplikasi', 'indonesia', 'sarapan', 'jendela', 'kulkas', 'gitar', 'sepeda', 'kelelawar', 'perpustakaan', 'handuk', 'kacamata', 'payung'];
const games = {};
const config = require('../../../config');
const { addPoint } = require('./points');
const gameAnswers = require('../../lib/game-answers');
const timers = {};

function scramble(word) {
  const letters = word.split('');
  do {
    letters.sort(() => Math.random() - 0.5);
  } while (letters.join('') === word && word.length > 1);
  return letters.join('');
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[^a-z]/g, '');
}

module.exports = {
  name: 'tebakkata',
  description: 'Tebak Kata: susun huruf acak jadi kata yang benar',
  usage: '.tebakkata start | jawab langsung di chat',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') {
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      return sock.sendMessage(id, { text: 'Tebak kata dibatalkan.' }, { quoted: msg });
    }
    if (!games[id] || args[0] === 'start') {
      const word = words[Math.floor(Math.random() * words.length)];
      games[id] = { word, scramble: scramble(word) };
      gameAnswers.register(id, (text, sender) => {
        if (normalize(text) !== word) return '❌ Salah! Coba lagi.';
        delete games[id];
        gameAnswers.clear(id);
        if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, config.games.tebakkata.pointsForCorrect).catch(() => {});
        return `Benar! 🎉 @${sender.split('@')[0]} jawabannya *${word}* (+${config.games.tebakkata.pointsForCorrect} poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      timers[id] = setTimeout(() => {
        delete games[id];
        gameAnswers.clear(id);
        sock.sendMessage(id, { text: `⏰ Waktu habis! Katanya: *${word}*` }).catch(() => {});
      }, config.games.tebakkata.timeout);
      return sock.sendMessage(id, {
        text: [
          `Tebak kata: *${games[id].scramble.toUpperCase()}* (${config.games.tebakkata.timeout / 1000} detik)`,
          'Hurufnya diacak. Susun jadi kata yang benar, jawab langsung di chat.'
        ].join('\n'),
        mentions: []
      }, { quoted: msg });
    }

    const guess = normalize(args.join(' '));
    if (!guess) return sock.sendMessage(id, { text: 'Masukkan tebakan, atau ketik langsung di chat.' }, { quoted: msg });
    if (guess === games[id].word) {
      const word = games[id].word;
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      await addPoint(id, msg.key.participant || msg.key.remoteJid, config.games.tebakkata.pointsForCorrect);
      return sock.sendMessage(id, { text: `Benar! 🎉 (+${config.games.tebakkata.pointsForCorrect} poin)` }, { quoted: msg });
    }
    return sock.sendMessage(id, { text: 'Salah! Coba lagi.' }, { quoted: msg });
  }
};
