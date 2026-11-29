const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'jual',
  description: 'Jual item dari inventory ke toko',
  usage: '.jual <item> [qty]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'jual', player => {
      const item = (args[0] || '').toLowerCase();
      const qty = args[1] === undefined ? 1 : rpg.validateAmount(args[1], 1, 9999);
      if (!item) return rpg.unchanged('Format: *.jual <item> [qty]*');
      if (qty === null || args.length > 2) return rpg.unchanged('Jumlah harus angka bulat positif (1-9999).');
      if (!Object.hasOwn(rpg.RESOURCES, item)) return rpg.unchanged(`Item "${item}" gak bisa dijual.`);
      if (!player.inventory?.[item] || player.inventory[item] < qty) return rpg.unchanged(`Kamu gak punya ${qty} ${item}.`);

      rpg.removeItem(player, item, qty);
      let price = rpg.RESOURCES[item].sell * qty;
      const bonus = player.job === 'pedagang' ? Math.ceil(price * 0.1) : 0;
      price += bonus;
      player.money += price;
      player.stats.trade++;

      return { text: `✅ Jual ${qty} ${rpg.RESOURCES[item].icon} ${item} → +${price} MC${bonus ? ` (bonus pedagang: +${bonus})` : ''}\nSaldo: ${player.money} MC` };
    });
  }
};
