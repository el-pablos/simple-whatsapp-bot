const config = require('../../../config');
const sewa = require('../../lib/sewa');
const theme = require('../../lib/biblical-theme');
const { isOwner } = require('../../lib/permissions');

module.exports = {
  name: 'sewalist',
  description: 'Owner: lihat semua grup yang nyewa dan statusnya',
  usage: '.sewalist',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;

    if (!(await isOwner(sock, msg, jid))) {
      return sock.sendMessage(jid, { text: 'Command ini cuma buat owner.' }, { quoted: msg });
    }

    const all = await sewa.list();
    if (!all.length) {
      return sock.sendMessage(jid, { text: 'Belum ada grup yang nyewa.' }, { quoted: msg });
    }

    const now = Date.now();
    const lines = all.map((item, i) => {
      const days = sewa.daysLeft(item);
      const status = sewa.isActive(item) ? `✅ ${days} hari lagi` : '❌ expired';
      return `  ${i + 1}. ${item.jid}\n     ${status}`;
    });

    return sock.sendMessage(jid, {
      text: [
        theme.banner('owner'),
        '',
        theme.section('Daftar Sewa'),
        lines.join('\n'),
        '',
        theme.footer()
      ].join('\n')
    }, { quoted: msg });
  }
};
