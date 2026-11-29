const gameAnswers = require('../../lib/game-answers');
const { addPoint } = require('./points');

const RIDDLES = [
  { q: 'Apa yang bisa kamu pegang tapi gak bisa lihat?', a: 'janji' },
  { q: 'Apa yang makin ditebal makin tipis?', a: 'pensil' },
  { q: 'Apa yang ada di ujung sana tapi gak pernah kesampean?', a: 'horizon' },
  { q: 'Apa yang gak punya kaki tapi bisa lari?', a: 'air' },
  { q: 'Apa yang punya banyak kunci tapi gak bisa bikin pintu?', a: 'piano' },
  { q: 'Apa yang naik tapi gak pernah turun?', a: 'umur' },
  { q: 'Apa yang kamu kasih ke orang lain tapi tetap milikmu?', a: 'nama' }
];
const games = {};
const timers = {};

module.exports = {
  name: 'tekateki',
  description: 'Teka-teki: jawab teka-teki logika',
  usage: '.tekateki start | jawab langsung di chat | .tekateki stop',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    if (args[0] === 'stop') { delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]); return sock.sendMessage(id, { text: 'Teka-teki dibatalkan.' }, { quoted: msg }); }
    if (!games[id] || args[0] === 'start') {
      const r = RIDDLES[Math.floor(Math.random() * RIDDLES.length)];
      games[id] = r;
      gameAnswers.register(id, (text, sender) => {
        if (text.toLowerCase().trim() !== r.a.toLowerCase()) return '❌ Salah! Coba lagi.';
        delete games[id]; gameAnswers.clear(id); if (timers[id]) clearTimeout(timers[id]);
        addPoint(id, sender, 3).catch(() => {});
        return `🎉 Benar! Jawabannya: ${r.a} (+3 poin)`;
      });
      if (timers[id]) clearTimeout(timers[id]);
      const timeout = 45000;
      timers[id] = setTimeout(() => { delete games[id]; gameAnswers.clear(id); sock.sendMessage(id, { text: `⏰ Waktu habis! Jawabannya: ${r.a}` }).catch(() => {}); }, timeout);
      return sock.sendMessage(id, { text: `Teka-teki: ${r.q} (${timeout/1000} detik). Jawab langsung di chat!` }, { quoted: msg });
    }
  }
};
