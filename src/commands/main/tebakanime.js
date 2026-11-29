const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const CHARACTERS = [
  { name: 'naruto', clue: 'Ninja berambut pirang dari Konoha, suka bilang "dattebayo".' },
  { name: 'luffy', clue: 'Kapten bajak laut karet dari East Blue.' },
  { name: 'goku', clue: 'Saiyan yang suka makan dan bertarung, punya Kamehameha.' },
  { name: 'levi', clue: 'Prajurit terkuat di Pasukan Pengintai, suapai bersih-bersih.' },
  { name: 'saitama', clue: 'Pahlawan botak yang bisa ngerubuhin musuh satu pukulan.' },
  { name: 'light yagami', clue: 'Pemilik Death Note yang mau bikin dunia tanpa kejahatan.' },
  { name: 'edward elric', clue: 'Alchemist muda dengan lengan kanan dan kaki kiri automail.' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tebakanime',
  description: 'Tebak karakter anime dari clue',
  usage: '.tebakanime start | jawab langsung di chat | .tebakanime stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak anime dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const c = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
      games[id] = c;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== c.name.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu ${c.name} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${c.name}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak anime: ${c.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
