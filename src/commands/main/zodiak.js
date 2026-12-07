const ZODIACS = [
  { n:'Capricorn', s:'♑', sm:[12,22], em:[1,19], el:'Tanah' }, { n:'Aquarius', s:'♒', sm:[1,20], em:[2,18], el:'Udara' },
  { n:'Pisces', s:'♓', sm:[2,19], em:[3,20], el:'Air' }, { n:'Aries', s:'♈', sm:[3,21], em:[4,19], el:'Api' },
  { n:'Taurus', s:'♉', sm:[4,20], em:[5,20], el:'Tanah' }, { n:'Gemini', s:'♊', sm:[5,21], em:[6,20], el:'Udara' },
  { n:'Cancer', s:'♋', sm:[6,21], em:[7,22], el:'Air' }, { n:'Leo', s:'♌', sm:[7,23], em:[8,22], el:'Api' },
  { n:'Virgo', s:'♍', sm:[8,23], em:[9,22], el:'Tanah' }, { n:'Libra', s:'♎', sm:[9,23], em:[10,22], el:'Udara' },
  { n:'Scorpio', s:'♏', sm:[10,23], em:[11,21], el:'Air' }, { n:'Sagittarius', s:'♐', sm:[11,22], em:[12,21], el:'Api' },
];

module.exports = {
  name: 'zodiak',
  description: 'Cek zodiak dari tanggal lahir',
  usage: '.zodiak <tanggal> <bulan>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const input = args.join(' ').trim();
    const m = input.match(/(\d{1,2})\s+([a-zA-Z]+|\d{1,2})/);
    if (!m) {
      return sock.sendMessage(jid, { text: 'Contoh: .zodiak 17 agustus atau .zodiak 17 8' }, { quoted: msg });
    }
    const MONTHS = { januari:1, februari:2, maret:3, april:4, mei:5, juni:6, juli:7, agustus:8, september:9, oktober:10, november:11, desember:12, jan:1, feb:2, mar:3, apr:4, agu:8, ags:8, sep:9, okt:10, nov:11, des:12 };
    const day = parseInt(m[1]);
    const month = MONTHS[m[2].toLowerCase()] || parseInt(m[2]);
    if (!day || !month || day < 1 || day > 31 || month < 1 || month > 12) {
      return sock.sendMessage(jid, { text: 'Tanggal/bulan ga valid. Contoh: .zodiak 17 agustus' }, { quoted: msg });
    }
    for (const z of ZODIACS) {
      const [sm, sd] = z.sm, [em, ed] = z.em;
      if (z.n === 'Capricorn') { if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return sock.sendMessage(jid, { text: `${z.s} Zodiak kamu: *${z.n}*\nElemen: ${z.el}` }, { quoted: msg }); }
      else if ((month === sm && day >= sd) || (month === em && day <= ed)) {
        return sock.sendMessage(jid, { text: `${z.s} Zodiak kamu: *${z.n}*\nElemen: ${z.el}` }, { quoted: msg });
      }
    }
    await sock.sendMessage(jid, { text: 'Tanggal ga ketemu zodiaknya' }, { quoted: msg });
  }
};
