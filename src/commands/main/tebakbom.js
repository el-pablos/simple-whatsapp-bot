const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const games = {};
const timers = {};
const GRID_SIZE = 9; // 3x3
const BOMB_COUNT = 3;

module.exports = {
  name: 'tebakbom',
  description: 'Tebak bom: pilih angka 1-9, hindari bom!',
  usage: '.tebakbom start | ketik angka 1-9 | .tebakbom stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak bom dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const bombs = new Set();
      while (bombs.size < BOMB_COUNT) bombs.add(Math.floor(Math.random() * GRID_SIZE) + 1);
      games[id] = { bombs, opened: new Set(), safe: GRID_SIZE - BOMB_COUNT };
      gameAnswers.register(id, (text, sender) => {
        const g = games[id]; if (!g) return null;
        const num = parseInt(text.replace(/[^0-9]/g, ''));
        if (!num || num < 1 || num > GRID_SIZE) return 'Pilih angka 1-9.';
        if (g.opened.has(num)) return '❌ Itu udah dibuka!';
        g.opened.add(num);
        if (g.bombs.has(num)) { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return `💣 BOOM! Kamu kena bom di angka ${num}! Game over.`; }
        const remaining = g.safe - g.opened.size + g.bombs.size;
        if (g.opened.size - [...g.bombs].filter(b => g.opened.has(b)).length >= g.safe) { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); addPoint(id, sender, 5).catch(() => {}); return `🎉 Aman! Kamu temuin semua sel aman! (+5 poin)\nBom di: ${[...g.bombs].join(', ')}`; }
        return `✅ Aman! Angka ${num} aman. Udah buka ${g.opened.size} sel.`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 60000;
      timers[id] = setTimeout(() => { const b = games[id]?.bombs; delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Bom di: ${b ? [...b].join(', ') : '?'}` }).catch(() => {}); }, timeout);
      const grid = Array.from({ length: GRID_SIZE }, (_, i) => i + 1).join(' ');
      return sock.sendMessage(id, { text: `Tebak Bom: pilih angka 1-9, ${BOMB_COUNT} bom tersembunyi!\nGrid: ${grid}\n(${timeout/1000} detik). Ketik angka langsung di chat!` }, { quoted: msg });
    }
  }
};
