const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const CHARACTERS = [
  { name: 'mario', clue: 'Tukang ledeng baju merah yang suka lompat ke pipa.' },
  { name: 'sonic', clue: 'Landak biru super cepat.' },
  { name: 'link', clue: 'Pahlawan Hyrule pakai pedang dan tameng.' },
  { name: 'kratos', clue: 'Dewa perang Yunani, bermata merah, pakai kapak.' },
  { name: 'lara croft', clue: 'Petualang wanita penggali artefak.' },
  { name: 'master chief', clue: 'Spartan super soldier baju hijau.' },
  { name: 'geralt', clue: 'Penyihir bermata kuning dari Rivia.' },
  { name: 'duke nukem', clue: 'Pahlawan macho yang suka bilang "Hail to the king".' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakchara',
  description: 'Tebak karakter game dari deskripsi',
  usage: '.tebakchara start | jawab langsung di chat | .tebakchara stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak karakter dibatalkan.' }, { quoted: msg }); }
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
      return sock.sendMessage(id, { text: `Tebak karakter: ${c.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
