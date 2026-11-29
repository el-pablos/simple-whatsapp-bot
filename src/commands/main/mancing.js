const rpg = require('../../lib/rpg-engine');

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
  execute(sock, msg) {
    return rpg.command(sock, msg, 'mancing', player => {
      if (rpg.isOnCooldown(player, 'mancing')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'mancing'))} lagi.`);
      if (!rpg.hasStamina(player, STAMINA_COST)) return rpg.unchanged('Stamina gak cukup. Istirahat dulu dengan *.heal*.');

      rpg.useStamina(player, STAMINA_COST);
      rpg.setCooldown(player, 'mancing');
      const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
      const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
      rpg.addItem(player, reward.item, qty);
      const leveled = rpg.addExp(player, reward.exp);
      player.stats.gather++;


      return {
        text: `🎣 Kamu mancing dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
      };
    });
  }
};
