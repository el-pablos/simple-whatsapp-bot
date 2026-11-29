const rpg = require('../../lib/rpg-engine');

const ITEM_SLOTS = {
  sword: 'weapon', bow: 'weapon', pickaxe: 'weapon', machete: 'weapon', fishingrod: 'accessory',
  potion: 'accessory', kucing: 'accessory', anjing: 'accessory'
};

module.exports = {
  name: 'equip',
  description: 'Pasang item dari inventory ke equipment slot',
  usage: '.equip <item>',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'equip', player => {
      const item = (args[0] || '').toLowerCase();
      if (!item) return rpg.unchanged('Format: *.equip <item>*');
      if (!player.inventory?.[item]) return rpg.unchanged(`Kamu gak punya ${item} di inventory.`);
      const slot = ITEM_SLOTS[item];
      if (!slot) return rpg.unchanged(`${item} gak bisa di-equip.`);

      if (player.equipment?.[slot]) rpg.addItem(player, player.equipment[slot], 1);
      rpg.removeItem(player, item, 1);
      if (!player.equipment) player.equipment = {};
      player.equipment[slot] = item;

      return { text: `✅ Equip ${item} ke slot ${slot}.` };
    });
  }
};
