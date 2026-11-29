const rpg = require('../../lib/rpg-engine');

// Recipe: input items → output item/equipment
const RECIPES = {
  sword: { inputs: { besi: 5, kayu: 2 }, output: 'sword', label: 'Pedang', exp: 20 },
  bow: { inputs: { kayu: 5, taring: 1 }, output: 'bow', label: 'Busur', exp: 15 },
  potion: { inputs: { sampah: 3, plastik: 2 }, output: 'potion', label: 'Ramuan', exp: 10 },
  pickaxe: { inputs: { besi: 3, batu: 5 }, output: 'pickaxe', label: 'Kapak tambang', exp: 15 },
  fishingrod: { inputs: { kayu: 3, plastik: 3 }, output: 'fishingrod', label: 'Pancing', exp: 10 }
};

module.exports = {
  name: 'craft',
  description: 'Craft item dari resource di inventory',
  usage: '.craft <recipe>',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'craft', player => {
      const recipeId = (args[0] || '').toLowerCase();
      if (!recipeId) {
        const list = Object.entries(RECIPES).map(([id, r]) => `  ✦ ${id} — butuh: ${Object.entries(r.inputs).map(([k,v]) => `${v} ${k}`).join(', ')} → ${r.label}`);
        return rpg.unchanged(`Resep craft:\n${list.join('\n')}\n\nCraft: *.craft <id>*`);
      }
      const recipe = RECIPES[recipeId];
      if (!recipe) return rpg.unchanged(`Resep gak ditemukan. Ketik *.craft* buat lihat daftar.`);

      for (const [item, qty] of Object.entries(recipe.inputs)) {
        if (!player.inventory?.[item] || player.inventory[item] < qty)
          return rpg.unchanged(`Bahan kurang: butuh ${qty} ${item}, punya ${player.inventory?.[item] || 0}.`);
      }
      for (const [item, qty] of Object.entries(recipe.inputs)) rpg.removeItem(player, item, qty);
      rpg.addItem(player, recipe.output, 1);
      const leveled = rpg.addExp(player, recipe.exp);
      player.stats.craft++;

      return { text: `🔨 Craft berhasil: ${recipe.label}! (+${recipe.exp} EXP)${leveled ? `\n🎉 Level up! Level ${player.level}` : ''}` };
    });
  }
};
