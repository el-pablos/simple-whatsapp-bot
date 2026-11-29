const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const STAMINA_COST = 10;
const REWARDS = [
  { item: 'sampah', min: 3, max: 8, exp: 5 },
  { item: 'besi', min: 1, max: 3, exp: 8 },
  { item: 'plastik', min: 2, max: 5, exp: 6 }
];

module.exports = {
  name: 'mulung',
  description: 'Mulung sampah, besi, plastik (cooldown 1 jam)',
  usage: '.mulung',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'mulung')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'mulung'))} lagi.` }, { quoted: msg });
    if (!rpg.hasStamina(player, STAMINA_COST)) return sock.sendMessage(jid, { text: 'Stamina gak cukup. Istirahat dulu dengan *.heal*.' }, { quoted: msg });

    rpg.useStamina(player, STAMINA_COST);
    rpg.setCooldown(player, 'mulung');
    const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
    const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
    rpg.addItem(player, reward.item, qty);
    const leveled = rpg.addExp(player, reward.exp);
    player.stats.gather++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `🗑️ Kamu mulung dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
    }, { quoted: msg });
  }
};
