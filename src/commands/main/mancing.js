const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const STAMINA_COST = 10;
const REWARDS = [
  { item: 'ikan', min: 1, max: 4, exp: 8 },
  { item: 'lobster', min: 1, max: 2, exp: 20 },
  { item: 'gurita', min: 1, max: 2, exp: 15 }
];

module.exports = {
  name: 'mancing',
  description: 'Mancing ikan/lobster/gurita (cooldown 1 jam)',
  usage: '.mancing',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'mancing')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'mancing'))} lagi.` }, { quoted: msg });
    if (!rpg.hasStamina(player, STAMINA_COST)) return sock.sendMessage(jid, { text: 'Stamina gak cukup. Istirahat dulu dengan *.heal*.' }, { quoted: msg });

    rpg.useStamina(player, STAMINA_COST);
    rpg.setCooldown(player, 'mancing');
    const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
    const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
    rpg.addItem(player, reward.item, qty);
    const leveled = rpg.addExp(player, reward.exp);
    player.stats.gather++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `🎣 Kamu mancing dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
    }, { quoted: msg });
  }
};
