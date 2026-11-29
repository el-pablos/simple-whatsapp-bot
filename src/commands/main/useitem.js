const rpg = require('../../lib/rpg-engine');

const EFFECTS = {
  potion: { type: 'heal', amount: 50, label: 'Ramuan +50 HP' }
};

module.exports = {
  name: 'useitem',
  description: 'Pakai item dari inventory (potion, dll)',
  usage: '.useitem <item>',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'useitem', player => {
      const item = (args[0] || '').toLowerCase();
      if (!item) return rpg.unchanged('Format: *.useitem <item>*');
      if (!player.inventory?.[item]) return rpg.unchanged(`Kamu gak punya ${item}.`);
      const effect = Object.hasOwn(EFFECTS, item) ? EFFECTS[item] : null;
      if (!effect) return rpg.unchanged(`${item} gak bisa dipakai.`);

      rpg.removeItem(player, item, 1);
      if (effect.type === 'heal') { rpg.heal(player, effect.amount); }

      return { text: `✅ Pakai ${effect.label}. HP: ${player.hp}/${player.maxHp}` };
    });
  }
};
