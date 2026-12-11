const holidays = require('../../lib/libur-nasional');
const { DAY_MS, todayWib, dateId } = require('../../lib/calendar');

const dates = Object.keys(holidays).sort();
const firstYear = dates[0].slice(0, 4), lastYear = dates.at(-1).slice(0, 4);

module.exports = {
  name: 'libur',
  description: 'Lima hari libur nasional terdekat menurut SKB, dihitung dalam WIB',
  usage: '.libur',
  async execute(sock, msg) {
    const today = todayWib();
    const upcoming = new Date(today).getUTCFullYear() < Number(firstYear) ? [] :
      dates.filter(date => Date.parse(date) >= today).slice(0, 5);
    const lines = ['📅 *Libur Nasional Terdekat:*'];
    for (const date of upcoming) {
      const time = Date.parse(date), days = (time - today) / DAY_MS;
      lines.push(`${days ? '⏰' : '🎉'} ${holidays[date]}\n ${dateId.format(time)}\n ${days ? `${days} hari lagi` : 'HARI INI!'}`);
    }
    lines.push(`Sumber: SKB tiga menteri ${firstYear}–${lastYear} (WIB; tanpa cuti bersama).`);
    if (upcoming.length < 5) lines.push('Data di luar periode tersebut belum tersedia di bot.');
    return sock.sendMessage(msg.key.remoteJid, { text: lines.join('\n\n') }, { quoted: msg });
  }
};
