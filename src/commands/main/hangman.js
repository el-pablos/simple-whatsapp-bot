const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const WORDS = ['javascript', 'whatsapp', 'indonesia', 'komputer', 'internet', 'database', 'moonveil', 'bot', 'game', 'rpg'];
const games = {};
const timers = {};
const MAX_WRONG = 6;

module.exports = {
  name: 'hangman',
  description: 'Hangman: tebak kata sebelum kesempatan habis',
  usage: '.hangman start | jawab langsung di chat (huruf atau kata) | .hangman stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Hangman dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const word = WORDS[Math.floor(Math.random() * WORDS.length)];
      games[id] = { word, guessed: new Set(), wrong: 0 };
      gameAnswers.register(id, (text, sender) => {
        const g = games[id]; if (!g) return null;
        const guess = text.toLowerCase().trim().replace(/[^a-z]/g, '');
        if (!guess) return null;
        if (guess === g.word) { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); addPoint(id, sender, 5).catch(() => {}); return `🎉 Benar! Katanya: ${g.word} (+5 poin)`; }
        if (guess.length === 1) {
          if (g.guessed.has(guess)) return '❌ Huruf itu udah ditebak!';
          g.guessed.add(guess);
          if (!g.word.includes(guess)) { g.wrong++; if (g.wrong >= MAX_WRONG) { const w = g.word; delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return `💀 Game over! Katanya: ${w}`; } return `❌ Salah! Sisa ${MAX_WRONG - g.wrong} kesempatan.`; }
          const display = g.word.split('').map(c => g.guessed.has(c) ? c : '_').join(' ');
          if (!display.includes('_')) { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); addPoint(id, sender, 5).catch(() => {}); return `🎉 Benar! Katanya: ${g.word} (+5 poin)`; }
          return `✅ Ada! ${display} (sisa ${MAX_WRONG - g.wrong} kesempatan)`;
        }
        return '❌ Salah! Coba tebak huruf atau kata lengkap.';
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 60000;
      timers[id] = setTimeout(() => { const w = games[id]?.word || ''; delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Katanya: ${w}` }).catch(() => {}); }, timeout);
      const display = word.split('').map(() => '_').join(' ');
      return sock.sendMessage(id, { text: `Hangman: ${display} (${timeout/1000} detik, max ${MAX_WRONG} salah)\nJawab huruf atau kata langsung di chat!` }, { quoted: msg });
    }
  }
};
