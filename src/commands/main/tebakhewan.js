const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const ANIMALS = [
  { name: 'gajah', clue: 'Hewan darat terbesar, punya belalai.' },
  { name: 'jerapah', clue: 'Hewan tertinggi, leher panjang.' },
  { name: 'hiu', clue: 'Predator laut bergigi tajam.' },
  { name: 'komodo', clue: 'Kadal raksasa dari Indonesia.' },
  { name: 'burung unta', clue: 'Burung terbesar, gak bisa terbang.' },
  { name: 'lumba-lumba', clue: 'Mamalia laut yang pintar.' },
  { name: 'kanguru', clue: 'Hewan berkantung dari Australia.' },
  { name: 'panda', clue: 'Beruang hitam putih pemakan bambu.' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tebakhewan',
  description: 'Tebak hewan dari clue',
  usage: '.tebakhewan start | jawab langsung di chat | .tebakhewan stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak hewan dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const a = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
      games[id] = a;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== a.name.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 3).catch(() => {});
        return `🎉 Benar! Itu ${a.name} (+3 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${a.name}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak hewan: ${a.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
