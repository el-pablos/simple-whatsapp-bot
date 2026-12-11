const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];

function parseDayMonth(dayText, monthText, year = 2000) {
  if (!/^\d{1,2}$/.test(dayText) || !monthText) return null;
  const name = monthText.toLowerCase();
  const month = /^\d{1,2}$/.test(name) ? Number(name) : MONTHS.findIndex(m =>
    m === name || m.slice(0, 3) === name || (m === 'agustus' && name === 'ags')) + 1;
  const day = Number(dayText);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return { day, month };
}

const ZODIACS = [
  { n:'Capricorn', s:'♑', sm:[12,22], em:[1,19], el:'Tanah' }, { n:'Aquarius', s:'♒', sm:[1,20], em:[2,18], el:'Udara' },
  { n:'Pisces', s:'♓', sm:[2,19], em:[3,20], el:'Air' }, { n:'Aries', s:'♈', sm:[3,21], em:[4,19], el:'Api' },
  { n:'Taurus', s:'♉', sm:[4,20], em:[5,20], el:'Tanah' }, { n:'Gemini', s:'♊', sm:[5,21], em:[6,20], el:'Udara' },
  { n:'Cancer', s:'♋', sm:[6,21], em:[7,22], el:'Air' }, { n:'Leo', s:'♌', sm:[7,23], em:[8,22], el:'Api' },
  { n:'Virgo', s:'♍', sm:[8,23], em:[9,22], el:'Tanah' }, { n:'Libra', s:'♎', sm:[9,23], em:[10,22], el:'Udara' },
  { n:'Scorpio', s:'♏', sm:[10,23], em:[11,21], el:'Air' }, { n:'Sagittarius', s:'♐', sm:[11,22], em:[12,21], el:'Api' },
];

function zodiac(month, day) {
  return ZODIACS.find(({ sm: [m1, d1], em: [m2, d2] }) =>
    (month === m1 && day >= d1) || (month === m2 && day <= d2));
}

const DAY_MS = 86_400_000;
// Pakai tengah malam UTC sebagai representasi tanggal sipil, bukan waktu kejadian.
function todayWib() {
  return Math.floor((Date.now() + 7 * 3_600_000) / DAY_MS) * DAY_MS;
}
const dateId = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' });

module.exports = { parseDayMonth, zodiac, DAY_MS, todayWib, dateId };
