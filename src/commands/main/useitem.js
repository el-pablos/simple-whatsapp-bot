const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const EFFECTS = {
  potion: { type: 'heal', amount: 50, label: 'Ramuan +50 HP' }
};

module.exports = {
  name: 'useitem',
  description: 'Pakai item dari inventory (potion, dll)',
  usage: '.useitem <item>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const item = (args[0] || '').toLowerCase();
    if (!item) return sock.sendMessage(jid, { text: 'Format: *.useitem <item>*' }, { quoted: msg });
    if (!player.inventory?.[item]) return sock.sendMessage(jid, { text: `Kamu gak punya ${item}.` }, { quoted: msg });
    const effect = EFFECTS[item];
    if (!effect) return sock.sendMessage(jid, { text: `${item} gak bisa dipakai.` }, { quoted: msg });

    rpg.removeItem(player, item, 1);
    if (effect.type === 'heal') { rpg.heal(player, effect.amount); }
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, { text: `✅ Pakai ${effect.label}. HP: ${player.hp}/${player.maxHp}` }, { quoted: msg });
  }
};
