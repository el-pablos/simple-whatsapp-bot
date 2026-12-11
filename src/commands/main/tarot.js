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

const ranks = 'Ace Two Three Four Five Six Seven Eight Nine Ten Page Knight Queen King'.split(' ');
const suits = [
  ['Cups', '🏆', [
    ['Hati terbuka untuk rasa baru', 'Perasaan yang dipendam'], ['Saling percaya', 'Hubungan berat sebelah'],
    ['Merayakan persahabatan', 'Merasa tersisih'], ['Perlu waktu untuk merenung', 'Mulai melihat kesempatan'],
    ['Berduka atas kehilangan', 'Belajar menerima'], ['Kenangan yang menghangatkan', 'Terjebak nostalgia'],
    ['Banyak pilihan menarik', 'Sulit membedakan angan dan kebutuhan'], ['Meninggalkan yang tak lagi cocok', 'Takut melangkah pergi'],
    ['Puas dengan yang dimiliki', 'Keinginan belum terpenuhi'], ['Kehangatan keluarga', 'Harapan keluarga berbenturan'],
    ['Kabar yang menyentuh hati', 'Ragu mengungkapkan rasa'], ['Ajakan penuh perhatian', 'Harapan terlalu muluk'],
    ['Empati dan batas yang sehat', 'Lelah menanggung emosi orang lain'], ['Tenang menghadapi gejolak', 'Emosi menguasai keputusan']
  ]],
  ['Wands', '🪄', [
    ['Percikan ide baru', 'Semangat belum menyala'], ['Menyusun arah perjalanan', 'Ragu keluar zona nyaman'],
    ['Melihat peluang lebih jauh', 'Rencana tertahan'], ['Merayakan hasil bersama', 'Fondasi perlu diperkuat'],
    ['Mengasah diri lewat persaingan', 'Konflik menguras tenaga'], ['Kerja keras diakui', 'Terlalu bergantung pada pujian'],
    ['Mempertahankan pendirian', 'Kewalahan menghadapi tekanan'], ['Kabar bergerak cepat', 'Komunikasi tersendat'],
    ['Tetap teguh menjelang akhir', 'Butuh jeda untuk pulih'], ['Memikul tanggung jawab', 'Saatnya berbagi beban'],
    ['Antusias mencoba hal baru', 'Sulit memulai ide'], ['Berani mengambil langkah', 'Tergesa tanpa persiapan'],
    ['Percaya diri mengajak orang lain', 'Membandingkan diri dengan sekitar'], ['Memimpin dengan visi', 'Menuntut hasil terlalu cepat']
  ]],
  ['Swords', '🗡️', [
    ['Kejernihan pikiran', 'Kesimpulan masih kabur'], ['Menimbang dua pilihan', 'Keputusan terlalu lama ditunda'],
    ['Mengakui luka hati', 'Luka mulai pulih'], ['Beristirahat untuk berpikir', 'Sulit memberi diri waktu tenang'],
    ['Menilai harga kemenangan', 'Ada ruang untuk berdamai'], ['Beranjak ke suasana tenang', 'Masa lalu masih membebani'],
    ['Memilih strategi dengan cermat', 'Perlu keterusterangan'], ['Merasa pilihan terbatas', 'Mulai melihat jalan keluar'],
    ['Kecemasan meminta perhatian', 'Berani berbagi kekhawatiran'], ['Menerima akhir yang berat', 'Bangkit setelah tersandung'],
    ['Meneliti sebelum bicara', 'Kabar belum teruji'], ['Tegas mengejar tujuan', 'Kata-kata terlalu tajam'],
    ['Jujur menetapkan batas', 'Penilaian terlalu keras'], ['Memutuskan dengan nalar', 'Nalar dipakai untuk mendominasi']
  ]],
  ['Pentacles', '🪙', [
    ['Peluang membangun bekal', 'Peluang belum dimanfaatkan'], ['Menyeimbangkan kewajiban', 'Jadwal mulai kewalahan'],
    ['Keterampilan saling melengkapi', 'Kerja sama kurang kompak'], ['Menjaga sumber daya', 'Terlalu takut kekurangan'],
    ['Perlu mencari dukungan', 'Bantuan mulai terlihat'], ['Berbagi dengan adil', 'Pemberian terasa bersyarat'],
    ['Sabar menunggu hasil', 'Perlu menilai kembali usaha'], ['Tekun melatih keterampilan', 'Rutinitas kehilangan arah'],
    ['Menikmati hasil mandiri', 'Harga diri diukur dari harta'], ['Membangun bekal lintas generasi', 'Perselisihan soal sumber daya'],
    ['Belajar dari tugas nyata', 'Rencana belum dijalankan'], ['Konsisten menepati janji', 'Rutinitas menjadi kaku'],
    ['Merawat kebutuhan sehari-hari', 'Lupa merawat diri sendiri'], ['Mengelola hasil dengan bijak', 'Mengejar status semata']
  ]]
];
const deck = MAJOR.concat(suits.flatMap(([suit, i, meanings]) =>
  meanings.map(([up, rev], index) => ({ n: `${ranks[index]} of ${suit}`, i, up, rev }))));

const positions = {
  single: ['Pesan hari ini'],
  '3': ['Masa Lalu', 'Sekarang', 'Masa Depan'],
  celtic: ['Situasi', 'Tantangan', 'Akar masalah', 'Masa lalu', 'Harapan', 'Masa depan dekat', 'Sikapmu', 'Lingkungan', 'Kekhawatiran', 'Kemungkinan hasil'],
  love: ['Dirimu', 'Pasangan', 'Hubungan'],
  'yes-no': ['Petunjuk']
};

module.exports = {
  name: 'tarot',
  description: 'Lima bacaan tarot dari 78 kartu, untuk hiburan',
  usage: '.tarot [single|3|celtic|love|yes-no] [pertanyaan]',
  async execute(sock, msg, args) {
    const first = args[0]?.toLowerCase();
    const explicit = Object.hasOwn(positions, first);
    const mode = explicit ? first : '3';
    const question = (explicit ? args.slice(1) : args).join(' ').trim();
    const reply = text => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
    if (question.length > 300) return reply('Pertanyaan maksimal 300 karakter.');

    const remaining = [...deck];
    const lines = [`🎴 *Tarot Reading* (${mode})`, 'Untuk hiburan.'];
    if (question) lines.push(`Pertanyaan: "${question}"`);
    for (const label of positions[mode]) {
      const [card] = remaining.splice(Math.floor(Math.random() * remaining.length), 1);
      const reversed = Math.random() < 0.5;
      lines.push(`${card.i} *${card.n}*${reversed ? ' (Terbalik)' : ''} — ${label}\n${reversed ? card.rev : card.up}`);
      if (mode === 'yes-no') lines.push(`Jawaban: ${reversed ? 'Tidak' : 'Ya'}`);
    }
    return reply(lines.join('\n\n'));
  }
};
