const games = {};
const config = require('../../../config');
const { addPoint } = require('./points');
const gameAnswers = require('../../lib/game-answers');
const timers = {};

module.exports = {
  name: 'tebakangka',
  description: 'Tebak Angka: tebak angka 1-100, jawab langsung di chat',
  usage: '.tebakangka start | jawab langsung di chat | .tebakangka stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') {
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      return sock.sendMessage(id, { text: 'Tebak angka dibatalkan.' }, { quoted: msg });
    }
    if (!games[id] || args[0] === 'start') {
      games[id] = { number: Math.floor(Math.random() * 100) + 1, tries: 0 };
      gameAnswers.register(id, (text, sender) => {
        const guess = parseInt(String(text || '').replace(/[^0-9]/g, ''), 10);
        if (!Number.isInteger(guess) || guess < 1 || guess > 100) return 'Masukkan angka dari 1 sampai 100.';
        games[id].tries++;
        if (guess === games[id].number) {
          const tries = games[id].tries;
          const num = games[id].number;
          delete games[id];
          gameAnswers.clear(id);
          if (timers[id]) clearTimeout(timers[id]);
          addPoint(id, sender, config.games.tebakangka.pointsForCorrect).catch(() => {});
          return `Benar! 🎉 @${sender.split('@')[0]} menebak dalam ${tries} percobaan. (+${config.games.tebakangka.pointsForCorrect} poin)`;
        }
        return guess < games[id].number ? 'Terlalu kecil! Coba lagi.' : 'Terlalu besar! Coba lagi.';
      });
      if (timers[id]) clearTimeout(timers[id]);
      const num = games[id].number;
      timers[id] = setTimeout(() => {
        delete games[id];
        gameAnswers.clear(id);
        sock.sendMessage(id, { text: `⏰ Waktu habis! Angkanya: *${num}*` }).catch(() => {});
      }, config.games.tebakangka.timeout);
      return sock.sendMessage(id, {
        text: `Game dimulai! Tebak angka antara 1-100. (${config.games.tebakangka.timeout / 1000} detik)\nJawab langsung di chat, gak perlu pakai command.`,
        mentions: []
      }, { quoted: msg });
    }

    // Fallback: jawaban via command .tebakangka <angka>
    if (!games[id]) return sock.sendMessage(id, { text: 'Ketik .tebakangka start untuk mulai.' }, { quoted: msg });
    const guess = parseInt(String(args[0] || '').replace(/[^0-9]/g, ''), 10);
    if (!Number.isInteger(guess) || guess < 1 || guess > 100) {
      return sock.sendMessage(id, { text: 'Masukkan angka tebakan dari 1 sampai 100.' }, { quoted: msg });
    }
    games[id].tries++;
    if (guess === games[id].number) {
      const tries = games[id].tries;
      delete games[id];
      gameAnswers.clear(id);
      if (timers[id]) clearTimeout(timers[id]);
      await addPoint(id, msg.key.participant || msg.key.remoteJid, config.games.tebakangka.pointsForCorrect);
      return sock.sendMessage(id, { text: `Benar! 🎉 Kamu menebak dalam ${tries} percobaan. (+${config.games.tebakangka.pointsForCorrect} poin)` }, { quoted: msg });
    } else if (guess < games[id].number) {
      return sock.sendMessage(id, { text: 'Terlalu kecil! Coba lagi.' }, { quoted: msg });
    } else {
      return sock.sendMessage(id, { text: 'Terlalu besar! Coba lagi.' }, { quoted: msg });
    }
  }
};
