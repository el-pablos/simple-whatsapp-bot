const { parseDayMonth, zodiac, DAY_MS, todayWib, dateId } = require('../../lib/calendar');

function birthday(input, today) {
  const iso = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const compact = input.match(/^(\d{1,2})([-/])(\d{1,2})(?:\2(\d{4}))?$/);
  const parts = iso ? [iso[3], iso[2], iso[1]] : compact ? [compact[1], compact[3], compact[4]] : input.split(/\s+/);
  const [d, m, y] = parts;
  if (parts.length < 2 || parts.length > 3 || (y !== undefined && !/^[1-9]\d{3}$/.test(y))) return null;
  const year = y ? Number(y) : undefined;
  const date = parseDayMonth(d, m, year);
  if (!date) return null;
  const { day, month } = date;
  if (year && Date.UTC(year, month - 1, day) > today) return null;

  const currentYear = new Date(today).getUTCFullYear();
  const anniversary = Date.UTC(currentYear, month - 1, day);
  let nextYear = currentYear, next = anniversary;
  // Ultah 29 Februari jatuh pada kemunculan 29 Februari berikutnya, bukan 1 Maret.
  while (next < today || new Date(next).getUTCDate() !== day) {
    next = Date.UTC(++nextYear, month - 1, day);
  }
  const days = (next - today) / DAY_MS;
  const lines = [`Ulang tahun: ${dateId.format(next)} (${days ? `${days} hari lagi` : 'hari ini!'}, WIB)`];
  if (year) lines.push(`Usia sekarang: ${currentYear - year - (anniversary > today ? 1 : 0)} tahun`);
  lines.push(`Zodiak: ${zodiac(month, day).n}`);
  return lines.join('\n');
}

module.exports = {
  name: 'ultah',
  description: 'Hitung mundur ulang tahun di WIB tanpa menyimpan pengingat',
  usage: '.ultah <tanggal> <bulan> [tahun] | .ultah DD-MM-YYYY',
  async execute(sock, msg, args) {
    const text = birthday(args.join(' '), todayWib()) || 'Tanggal lahir tidak valid. Contoh: .ultah 17 agustus 2000 atau .ultah 17-08-2000';
    return sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  }
};
