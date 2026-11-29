const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const FILMS = [
  { clue: 'Film tentang cinta di kapal yang tenggelam (1997).', answer: 'titanic' },
  { clue: 'Film superhero kelelawar dari Gotham.', answer: 'batman' },
  { clue: 'Film dinosaurus dan taman tema (1993).', answer: 'jurassic park' },
  { clue: 'Film robot dari luar angkasa yang jadi sahabat (2008).', answer: 'wall-e' },
  { clue: 'Film tentang balita yang bisa bicara dengan orang dewasa.', answer: 'baby boss' },
  { clue: 'Film animasi tentang ikan clownfish yang nyari anaknya.', answer: 'finding nemo' },
  { clue: 'Film tentang cincin yang harus dihancurkan.', answer: 'lord of the rings' },
  { clue: 'Film superhero dari Marvel dengan kostum merah biru.', answer: 'spiderman' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakfilm',
  description: 'Tebak judul film dari deskripsi',
  usage: '.tebakfilm start | jawab langsung di chat | .tebakfilm stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak film dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const f = FILMS[Math.floor(Math.random() * FILMS.length)];
      games[id] = f;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== f.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu ${f.answer} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${f.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak film: ${f.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
