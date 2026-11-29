const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const SENTENCES = [
  { partial: 'Gajah itu ___ sekali', answer: 'besar', options: 'besar/kecil/merah' },
  { partial: 'Air itu ___ di gelas', answer: 'penuh', options: 'penuh/kosong/panas' },
  { partial: 'Matahari ___ di waktu pagi', answer: 'terbit', options: 'terbit/terbenam/hujan' },
  { partial: 'Orang lapar butuh ___', answer: 'makan', options: 'makan/tidur/lari' },
  { partial: 'Buku itu dipakai untuk ___', answer: 'membaca', options: 'membaca/makan/mandi' }
];
const games = {}; const timers = {};

module.exports = {
  name: 'tebakkalimat',
  description: 'Lengkapi kalimat yang hilang',
  usage: '.tebakkalimat start | jawab langsung di chat | .tebakkalimat stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Tebak kalimat dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const s = SENTENCES[Math.floor(Math.random() * SENTENCES.length)];
      games[id] = s;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== s.answer.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 3).catch(() => {});
        return `🎉 Benar! Jawabannya: ${s.answer} (+3 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 30000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${s.answer}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Tebak kalimat: "${s.partial}" (${s.options}) (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
