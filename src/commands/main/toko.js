const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'toko',
  description: 'Liat daftar toko Moonveil World',
  usage: '.toko',
  async execute(sock, msg, args) {
    const lines = Object.entries(rpg.SHOP_ITEMS).map(([id, item]) => `  ✦ ${item.icon} ${item.label} — ${item.price} MC (ID: ${id})`);
    return sock.sendMessage(msg.key.remoteJid, {
      text: [
        theme.section('Toko Moonveil'),
        ...lines,
        theme.sectionClose(),
        `Beli: *.beli <id>* | Jual resource: *.jual <item>*`
      ].join('\n')
    }, { quoted: msg });
  }
};
