const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const EMOJIS = [
  { emoji: '🍎🍊🍌🍇', answer: 'buah' },
  { emoji: '🐶🐱🐭🐹', answer: 'hewan' },
  { emoji: '⚽🏀🎾🏈', answer: 'olahraga' },
  { emoji: '🚗✈️🚂🚢', answer: 'kendaraan' },
  { emoji: '🎸🎹🥁🎺', answer: 'alat musik' },
  { emoji: '☀️🌧️⛅❄️', answer: 'cuaca' },
  { emoji: '🍔🍟🌭🍕', answer: 'makanan' },
  { emoji: '📱💻⌨️🖥️', answer: 'elektronik' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakemoji',
  description: 'Tebak kategori dari deretan emoji',
  usage: '.tebakemoji start | jawab langsung di chat | .tebakemoji stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak emoji dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const e = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
      games[id] = e;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== e.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 3).catch(() => {});
        return `🎉 Benar! Katanya: ${e.answer} (+3 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 30000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Katanya: ${e.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak emoji: apa kategori dari ${e.emoji}? (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
