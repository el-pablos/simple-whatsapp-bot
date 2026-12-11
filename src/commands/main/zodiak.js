const { parseDayMonth, zodiac } = require('../../lib/calendar');

module.exports = {
  name: 'zodiak',
  description: 'Cek zodiak dari tanggal lahir',
  usage: '.zodiak <tanggal> <bulan>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const date = args.length === 2 && parseDayMonth(...args);
    if (!date) return sock.sendMessage(jid, { text: 'Tanggal/bulan tidak valid. Contoh: .zodiak 17 agustus atau .zodiak 17 8' }, { quoted: msg });
    const z = zodiac(date.month, date.day);
    return sock.sendMessage(jid, { text: `${z.s} Zodiak kamu: *${z.n}*\nElemen: ${z.el}` }, { quoted: msg });
  }
};
