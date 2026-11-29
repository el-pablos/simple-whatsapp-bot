const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const SLOTS = ['weapon', 'armor', 'accessory'];
const ITEM_SLOTS = {
  sword: 'weapon', bow: 'weapon', pickaxe: 'weapon', machete: 'weapon', fishingrod: 'accessory',
  potion: 'accessory', kucing: 'accessory', anjing: 'accessory'
};

module.exports = {
  name: 'equip',
  description: 'Pasang item dari inventory ke equipment slot',
  usage: '.equip <item>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const item = (args[0] || '').toLowerCase();
    if (!item) return sock.sendMessage(jid, { text: 'Format: *.equip <item>*' }, { quoted: msg });
    if (!player.inventory?.[item]) return sock.sendMessage(jid, { text: `Kamu gak punya ${item} di inventory.` }, { quoted: msg });
    const slot = ITEM_SLOTS[item];
    if (!slot) return sock.sendMessage(jid, { text: `${item} gak bisa di-equip.` }, { quoted: msg });

    if (player.equipment?.[slot]) rpg.addItem(player, player.equipment[slot], 1);
    rpg.removeItem(player, item, 1);
    if (!player.equipment) player.equipment = {};
    player.equipment[slot] = item;
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, { text: `✅ Equip ${item} ke slot ${slot}.` }, { quoted: msg });
  }
};
