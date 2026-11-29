const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const WORDS = ['komputer', 'whatsapp', 'moonveil', 'indonesia', 'javascript', 'database', 'internet', 'aplikasi', 'sarapan', 'jendela', 'kulkas', 'gitar', 'sepeda', 'kelelawar', 'perpustakaan'];
const games = {}; const timers = {};

function scramble(word) {
  const letters = word.split('');
  do { letters.sort(() => Math.random() - 0.5); } while (letters.join('') === word && word.length > 1);
  return letters.join('');
}
function normalize(text) { return String(text || '').toLowerCase().replace(/[^a-z]/g, ''); }

module.exports = {
  name: 'susunkata',
  description: 'Susun huruf acak jadi kata yang benar',
  usage: '.susunkata start | jawab langsung di chat | .susunkata stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Susun kata dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const word = WORDS[Math.floor(Math.random() * WORDS.length)];
      games[id] = { word, scramble: scramble(word) };
      gameAnswers.register(id, (text, sender) => {
        if (normalize(text) !== word) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 3).catch(() => {});
        return `🎉 Benar! Katanya: ${word} (+3 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 60000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Katanya: ${word}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Susun kata: *${games[id].scramble.toUpperCase()}* (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
