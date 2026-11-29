const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const COUNTRIES = [
  { clue: 'Negara kepulauan terbesar di dunia, ibukota Jakarta.', answer: 'indonesia' },
  { clue: 'Negara sakura, ibukota Tokyo.', answer: 'jepang' },
  { clue: 'Negara kanguru, ibukota Canberra.', answer: 'australia' },
  { clue: 'Negara menara Eiffel, ibukota Paris.', answer: 'prancis' },
  { clue: 'Negara pizza dan pasta, ibukota Roma.', answer: 'italia' },
  { clue: 'Negara tembok besar, ibukota Beijing.', answer: 'cina' },
  { clue: 'Negara matador, ibukota Madrid.', answer: 'spanyol' },
  { clue: 'Negara vodka, ibukota Moskow.', answer: 'rusia' },
  { clue: 'Negara piramida, ibukota Kairo.', answer: 'mesir' },
  { clue: 'Negara k-pop, ibukota Seoul.', answer: 'korea selatan' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebaknegara',
  description: 'Tebak negara dari clue',
  usage: '.tebaknegara start | jawab langsung di chat | .tebaknegara stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak negara dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const c = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
      games[id] = c;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== c.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu ${c.answer} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${c.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak negara: ${c.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
