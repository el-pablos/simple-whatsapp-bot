const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'beli',
  description: 'Beli item dari toko',
  usage: '.beli <item> [qty]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'beli', player => {
      const item = (args[0] || '').toLowerCase();
      const qty = args[1] === undefined ? 1 : rpg.validateAmount(args[1], 1, 9999);
      if (!item || !Object.hasOwn(rpg.SHOP_ITEMS, item)) return rpg.unchanged(`Item gak ada di toko. Ketik *.toko* buat lihat daftar.`);
      if (qty === null || args.length > 2) return rpg.unchanged('Jumlah harus angka bulat positif (1-9999).');

      let price = rpg.SHOP_ITEMS[item].price * qty;
      const discount = player.job === 'pedagang' ? Math.floor(price * 0.1) : 0;
      price -= discount;
      if (player.money < price) return rpg.unchanged(`Mooncoin gak cukup. Butuh ${price} MC, punya ${player.money} MC.`);

      player.money -= price;
      rpg.addItem(player, item, qty);
      player.stats.trade++;

      return { text: `✅ Beli ${qty} ${rpg.SHOP_ITEMS[item].icon} ${rpg.SHOP_ITEMS[item].label} → -${price} MC${discount ? ` (diskon pedagang: -${discount})` : ''}\nSaldo: ${player.money} MC` };
    });
  }
};
