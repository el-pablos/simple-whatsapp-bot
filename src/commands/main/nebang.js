const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

const STAMINA_COST = 15;
const REWARDS = [
  { item: 'kayu', min: 2, max: 5, exp: 10 },
  { item: 'kayu', min: 3, max: 7, exp: 15 }
];

module.exports = {
  name: 'nebang',
  description: 'Tebang pohon, dapat kayu (cooldown 1 jam)',
  usage: '.nebang',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'nebang')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'nebang'))} lagi.` }, { quoted: msg });
    if (!rpg.hasStamina(player, STAMINA_COST)) return sock.sendMessage(jid, { text: 'Stamina gak cukup. Istirahat dulu dengan *.heal*.' }, { quoted: msg });

    rpg.useStamina(player, STAMINA_COST);
    rpg.setCooldown(player, 'nebang');
    const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
    const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
    const bonus = player.job === 'penebang' ? Math.ceil(qty * 0.5) : 0;
    const total = qty + bonus;
    rpg.addItem(player, reward.item, total);
    const leveled = rpg.addExp(player, reward.exp);
    player.stats.gather++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `🪓 Kamu nebang pohon dan dapet *${total} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${bonus ? ` (bonus job: +${bonus})` : ''}${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
    }, { quoted: msg });
  }
};
