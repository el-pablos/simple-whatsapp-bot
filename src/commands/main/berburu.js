const rpg = require('../../lib/rpg-engine');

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
  execute(sock, msg) {
    return rpg.command(sock, msg, 'berburu', player => {
      if (rpg.isOnCooldown(player, 'berburu')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'berburu'))} lagi.`);
      if (!rpg.hasStamina(player, STAMINA_COST)) return rpg.unchanged('Stamina gak cukup. Istirahat dulu dengan *.heal*.');

      rpg.useStamina(player, STAMINA_COST);
      rpg.setCooldown(player, 'berburu');
      const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
      const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
      rpg.addItem(player, reward.item, qty);
      const leveled = rpg.addExp(player, reward.exp);
      player.stats.gather++;


      return {
        text: `🏹 Kamu berburu dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
      };
    });
  }
};
