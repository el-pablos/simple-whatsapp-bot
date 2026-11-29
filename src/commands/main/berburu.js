const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const STAMINA_COST = 25;
const REWARDS = [
  { item: 'daging', min: 1, max: 3, exp: 15 },
  { item: 'kulit', min: 1, max: 2, exp: 20 },
  { item: 'taring', min: 1, max: 1, exp: 40 }
];

module.exports = {
  name: 'berburu',
  description: 'Berburu daging/kulit/taring (cooldown 2 jam)',
  usage: '.berburu',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'berburu')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'berburu'))} lagi.` }, { quoted: msg });
    if (!rpg.hasStamina(player, STAMINA_COST)) return sock.sendMessage(jid, { text: 'Stamina gak cukup. Istirahat dulu dengan *.heal*.' }, { quoted: msg });

    rpg.useStamina(player, STAMINA_COST);
    rpg.setCooldown(player, 'berburu');
    const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
    const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
    rpg.addItem(player, reward.item, qty);
    const leveled = rpg.addExp(player, reward.exp);
    player.stats.gather++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `🏹 Kamu berburu dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
    }, { quoted: msg });
  }
};
