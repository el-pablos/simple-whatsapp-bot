const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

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
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const recipeId = (args[0] || '').toLowerCase();
    if (!recipeId) {
      const list = Object.entries(RECIPES).map(([id, r]) => `  ✦ ${id} — butuh: ${Object.entries(r.inputs).map(([k,v]) => `${v} ${k}`).join(', ')} → ${r.label}`);
      return sock.sendMessage(jid, { text: `Resep craft:\n${list.join('\n')}\n\nCraft: *.craft <id>*` }, { quoted: msg });
    }
    const recipe = RECIPES[recipeId];
    if (!recipe) return sock.sendMessage(jid, { text: `Resep gak ditemukan. Ketik *.craft* buat lihat daftar.` }, { quoted: msg });

    for (const [item, qty] of Object.entries(recipe.inputs)) {
      if (!player.inventory?.[item] || player.inventory[item] < qty)
        return sock.sendMessage(jid, { text: `Bahan kurang: butuh ${qty} ${item}, punya ${player.inventory?.[item] || 0}.` }, { quoted: msg });
    }
    for (const [item, qty] of Object.entries(recipe.inputs)) rpg.removeItem(player, item, qty);
    rpg.addItem(player, recipe.output, 1);
    const leveled = rpg.addExp(player, recipe.exp);
    player.stats.craft++;
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, { text: `🔨 Craft berhasil: ${recipe.label}! (+${recipe.exp} EXP)${leveled ? `\n🎉 Level up! Level ${player.level}` : ''}` }, { quoted: msg });
  }
};
