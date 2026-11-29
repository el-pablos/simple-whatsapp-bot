const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'inventory',
  description: 'Liat inventory RPG kamu',
  usage: '.inventory',
  aliases: ['inv', 'tas'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const items = Object.entries(player.inventory || {}).filter(([_, qty]) => qty > 0);
    if (!items.length) return sock.sendMessage(jid, { text: 'Inventory kamu kosong. Mulai gather dulu: *.nebang*, *.mulung*, *.mining*' }, { quoted: msg });
    const lines = items.map(([item, qty]) => `  ✦ ${rpg.RESOURCES[item]?.icon || '📦'} ${item} — ${qty}`);
    return sock.sendMessage(jid, {
      text: [
        theme.section('Inventory'),
        ...lines,
        theme.sectionClose(),
        `Jual item: *.jual <item> <qty>*`
      ].join('\n')
    }, { quoted: msg });
  }
};
