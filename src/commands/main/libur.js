const HOLIDAYS = {
  '2026-01-01': 'Tahun Baru Masehi', '2026-01-17': 'Tahun Baru Imlek 2577', '2026-01-17': 'Isra Mikraj',
  '2026-03-19': 'Hari Raya Nyepi', '2026-03-20': 'Hari Raya Idul Fitri', '2026-03-21': 'Hari Raya Idul Fitri',
  '2026-04-03': 'Wafat Isa Almasih', '2026-05-01': 'Hari Buruh Internasional', '2026-05-14': 'Kenaikan Isa Almasih',
  '2026-05-27': 'Hari Raya Idul Adha', '2026-06-01': 'Hari Lahir Pancasila', '2026-06-16': 'Tahun Baru Hijriah',
  '2026-08-17': 'Hari Kemerdekaan RI', '2026-08-26': 'Maulid Nabi Muhammad', '2026-12-25': 'Hari Raya Natal',
};
const DAYS_ID = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const MONTHS_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const ZODIACS = [
  { n:'Capricorn', s:'♑', sm:[12,22], em:[1,19] }, { n:'Aquarius', s:'♒', sm:[1,20], em:[2,18] },
  { n:'Pisces', s:'♓', sm:[2,19], em:[3,20] }, { n:'Aries', s:'♈', sm:[3,21], em:[4,19] },
  { n:'Taurus', s:'♉', sm:[4,20], em:[5,20] }, { n:'Gemini', s:'♊', sm:[5,21], em:[6,20] },
  { n:'Cancer', s:'♋', sm:[6,21], em:[7,22] }, { n:'Leo', s:'♌', sm:[7,23], em:[8,22] },
  { n:'Virgo', s:'♍', sm:[8,23], em:[9,22] }, { n:'Libra', s:'♎', sm:[9,23], em:[10,22] },
  { n:'Scorpio', s:'♏', sm:[10,23], em:[11,21] }, { n:'Sagittarius', s:'♐', sm:[11,22], em:[12,21] },
];

function fmtID(d) { return `${DAYS_ID[d.getDay()]}, ${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`; }

function zodiac(m, d) {
  for (const z of ZODIACS) {
    const [sm, sd] = z.sm, [em, ed] = z.em;
    if (z.n === 'Capricorn') { if ((m === 12 && d >= 22) || (m === 1 && d <= 19)) return z; }
    else if ((m === sm && d >= sd) || (m === em && d <= ed)) return z;
  }
  return null;
}

module.exports = {
  name: 'libur',
  description: 'Cek hari libur nasional terdekat',
  usage: '.libur',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const now = new Date();
    const upcoming = Object.entries(HOLIDAYS)
      .map(([k, v]) => ({ k, v, d: new Date(k) }))
      .filter(h => h.d >= now)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
    let text = '📅 *Libur Nasional Terdekat:*\n\n';
    for (const h of upcoming) {
      const days = Math.ceil((h.d - now) / 86400000);
      text += `${days === 0 ? '🎉' : '⏰'} ${h.v}\n ${fmtID(h.d)}\n ${days === 0 ? 'HARI INI!' : days + ' hari lagi'}\n\n`;
    }
    if (!upcoming.length) text += 'Data libur 2026 udah lewat semua';
    await sock.sendMessage(jid, { text }, { quoted: msg });
  }
};
