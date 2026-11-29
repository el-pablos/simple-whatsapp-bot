const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const MAX_QTY = 9999;

function validateQty(input) {
  const qty = parseInt(input);
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return null;
  return qty;
}

module.exports = {
  name: 'beli',
  description: 'Beli item dari toko',
  usage: '.beli <item> [qty]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const item = (args[0] || '').toLowerCase();
    const qty = validateQty(args[1]) || 1;
    if (!item || !rpg.SHOP_ITEMS[item]) return sock.sendMessage(jid, { text: `Item gak ada di toko. Ketik *.toko* buat lihat daftar.` }, { quoted: msg });

    let price = rpg.SHOP_ITEMS[item].price * qty;
    const discount = player.job === 'pedagang' ? Math.floor(price * 0.1) : 0;
    price -= discount;
    if (player.money < price) return sock.sendMessage(jid, { text: `Mooncoin gak cukup. Butuh ${price} MC, punya ${player.money} MC.` }, { quoted: msg });

    player.money -= price;
    rpg.addItem(player, item, qty);
    player.stats.trade++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `✅ Beli ${qty} ${rpg.SHOP_ITEMS[item].icon} ${rpg.SHOP_ITEMS[item].label} → -${price} MC${discount ? ` (diskon pedagang: -${discount})` : ''}\nSaldo: ${player.money} MC`
    }, { quoted: msg });
  }
};
