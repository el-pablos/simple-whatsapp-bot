const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const LOGOS = [
  { brand: 'google', clue: 'Mesin pencari terbesar dunia, logonya warna-warni.' },
  { brand: 'apple', clue: 'Perusahaan teknologi, logonya buah yang digigit.' },
  { brand: 'nike', clue: 'Brand olahraga, logonya tanda centang.' },
  { brand: 'mcdonalds', clue: 'Restoran cepat saji, logonya huruf M kuning.' },
  { brand: 'coca cola', clue: 'Minuman bersoda, logonya tulisan merah putih melengkung.' },
  { brand: 'toyota', clue: 'Mobil Jepang, logonya tiga elips.' },
  { brand: 'samsung', clue: 'Elektronik Korea, logonya tulisan biru.' },
  { brand: 'facebook', clue: 'Media sosial, logonya huruf f biru.' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebaklogo',
  description: 'Tebak brand dari deskripsi logo',
  usage: '.tebaklogo start | jawab langsung di chat | .tebaklogo stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak logo dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const l = LOGOS[Math.floor(Math.random() * LOGOS.length)];
      games[id] = l;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== l.brand.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 4).catch(() => {});
        return `🎉 Benar! Itu ${l.brand} (+4 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Itu ${l.brand}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak logo: ${l.clue} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
