const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const ELEMENTS = [
  { symbol: 'H', name: 'hidrogen', number: 1 },
  { symbol: 'O', name: 'oksigen', number: 8 },
  { symbol: 'C', name: 'karbon', number: 6 },
  { symbol: 'N', name: 'nitrogen', number: 7 },
  { symbol: 'Fe', name: 'besi', number: 26 },
  { symbol: 'Au', name: 'emas', number: 79 },
  { symbol: 'Ag', name: 'perak', number: 47 },
  { symbol: 'Na', name: 'natrium', number: 11 },
  { symbol: 'K', name: 'kalium', number: 19 },
  { symbol: 'Ca', name: 'kalsium', number: 20 }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakkimia',
  description: 'Tebak nama unsur kimia dari simbol',
  usage: '.tebakkimia start | jawab langsung di chat | .tebakkimia stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak kimia dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const e = ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
      games[id] = e;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== e.name.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! ${e.symbol} = ${e.name} (no. ${e.number}) (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 30000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! ${e.symbol} = ${e.name}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak kimia: unsur "${e.symbol}" (no. ${e.number}) apa namanya? (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
