const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'jual',
  description: 'Jual item dari inventory ke toko',
  usage: '.jual <item> [qty]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const item = (args[0] || '').toLowerCase();
    const qty = rpg.validateAmount(args[1], 1, 9999) || 1;
    if (!item) return sock.sendMessage(jid, { text: 'Format: *.jual <item> [qty]*' }, { quoted: msg });
    if (args[1] && !rpg.validateAmount(args[1], 1, 9999)) return sock.sendMessage(jid, { text: 'Jumlah harus angka bulat positif (1-9999).' }, { quoted: msg });
    if (!rpg.RESOURCES[item]) return sock.sendMessage(jid, { text: `Item "${item}" gak bisa dijual.` }, { quoted: msg });
    if (!player.inventory?.[item] || player.inventory[item] < qty) return sock.sendMessage(jid, { text: `Kamu gak punya ${qty} ${item}.` }, { quoted: msg });

    rpg.removeItem(player, item, qty);
    let price = rpg.RESOURCES[item].sell * qty;
    const bonus = player.job === 'pedagang' ? Math.ceil(price * 0.1) : 0;
    price += bonus;
    player.money += price;
    player.stats.trade++;
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, { text: `✅ Jual ${qty} ${rpg.RESOURCES[item].icon} ${item} → +${price} MC${bonus ? ` (bonus pedagang: +${bonus})` : ''}\nSaldo: ${player.money} MC` }, { quoted: msg });
  }
};
