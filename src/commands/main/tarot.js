const MAJOR = [
  { n:'The Fool', i:'🃏', up:'Awal baru, spontan, petualangan, potensi tak terbatas', rev:'Keceroboohan, risiko berlebihan, naif' },
  { n:'The Magician', i:'🎩', up:'Manifestasi, kreativitas, keterampilan, konsentrasi', rev:'Manipulasi, tipu daya, potensi terbuang' },
  { n:'The High Priestess', i:'🌙', up:'Intuisi, misteri, kebijaksanaan batin, rahasia', rev:'Mengabaikan intuisi, informasi tersembunyi' },
  { n:'The Empress', i:'👑', up:'Kelimpahan, keindahan, pengasuhan, kreativitas mengalir', rev:'Blokade kreatif, ketergantungan, kurang self-care' },
  { n:'The Emperor', i:'🏛️', up:'Otoritas, struktur, kepemimpinan, disiplin', rev:'Dominasi, kekakuan, penyalahgunaan kekuasaan' },
  { n:'The Hierophant', i:'⛪', up:'Tradisi, pembelajaran, mentor, institusi', rev:'Pemberontakan, non-konformitas, mencari jalan sendiri' },
  { n:'The Lovers', i:'💕', up:'Cinta, harmoni, pilihan dari hati, keselarasan nilai', rev:'Ketidakharmonisan, konflik nilai, pilihan buruk' },
  { n:'The Chariot', i:'⚔️', up:'Kemenangan, tekad, kendali, fokus', rev:'Kehilangan kendali, agresi, kurang arah' },
  { n:'Strength', i:'🦁', up:'Kekuatan batin, keberanian, kesabaran, belas kasih', rev:'Keraguan diri, kelemahan, kehilangan keberanian' },
  { n:'The Hermit', i:'🏮', up:'Kontemplasi, introspeksi, kebijaksanaan, mencari petunjuk', rev:'Isolasi, penolakan bantuan, kesepian' },
  { n:'Wheel of Fortune', i:'🎡', up:'Perubahan, takdir, keberuntungan, titik balik', rev:'Keburukan, stagnasi, melawan arus' },
  { n:'Justice', i:'⚖️', up:'Keadilan, kebenaran, keseimbangan, akibat', rev:'Ketidakadilan, ketidakjujuran, pertanggungjawaban dihindari' },
  { n:'The Hanged Man', i:'🙃', up:'Berpikir baru, pengorbanan, perspektif berbeda, melepaskan', rev:'Stagnasi, penundaan, menolak perubahan' },
  { n:'Death', i:'💀', up:'Transformasi, akhir dan awal, perubahan besar, pembaruan', rev:'Menolak perubahan, ketakutan, stagnasi' },
  { n:'Temperance', i:'😇', up:'Keseimbangan, moderasi, harmoni, kesabaran', rev:'Ketidakseimbangan, berlebihan, kekacauan' },
  { n:'The Devil', i:'😈', up:'Keterikatan, obsesi, materialisme, godaan', rev:'Pembebasan, melepaskan belenggu, kemandirian' },
  { n:'The Tower', i:'🗼', up:'Perubahan mendadak, kejutan, kehancuran, pencerahan', rev:'Menghindari bencana, ketakutan perubahan' },
  { n:'The Star', i:'⭐', up:'Harapan, inspirasi, kebahagiaan, pemulihan', rev:'Putus asa, kehilangan harapan, pesimisme' },
  { n:'The Moon', i:'🌕', up:'Ilusi, intuisi, ketidakpastian, alam bawah sadar', rev:'Kebingungan terungkap, kebenaran muncul' },
  { n:'The Sun', i:'☀️', up:'Kesuksesan, kegembiraan, vitalitas, kepositifan', rev:'Kesuksesan tertunda, kesombongan, kebahagiaan semu' },
  { n:'Judgement', i:'📯', up:'Kebangkitan, penilaian diri, penebusan, keputusan penting', rev:'Penilaian diri gagal, penolakan panggilan' },
  { n:'The World', i:'🌍', up:'Penyelesaian, pencapaian, keutuhan, keberhasilan penuh', rev:'Penyelesaian tertunda, kurang, rasa tidak selesai' },
];

function drawCard() {
  const card = MAJOR[Math.floor(Math.random() * MAJOR.length)];
  const reversed = Math.random() < 0.5;
  return { ...card, reversed, meaning: reversed ? card.rev : card.up };
}

module.exports = {
  name: 'tarot',
  description: 'Tarot reading dengan 22 Major Arcana',
  usage: '.tarot [pertanyaan]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const question = args.join(' ').trim();
    const cards = [drawCard(), drawCard(), drawCard()];
    const labels = ['Masa Lalu', 'Sekarang', 'Masa Depan'];
    let text = '🎴 *Tarot Reading*\n\n';
    if (question) text += `Pertanyaan: "${question}"\n\n`;
    for (let i = 0; i < 3; i++) {
      const c = cards[i];
      text += `${c.i} *${c.n}*${c.reversed ? ' (Terbalik)' : ''} — ${labels[i]}\n`;
      text += `${c.meaning}\n\n`;
    }
    await sock.sendMessage(jid, { text }, { quoted: msg });
  }
};
