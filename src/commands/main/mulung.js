const rpg = require('../../lib/rpg-engine');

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
  execute(sock, msg) {
    return rpg.command(sock, msg, 'mulung', player => {
      if (rpg.isOnCooldown(player, 'mulung')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'mulung'))} lagi.`);
      if (!rpg.hasStamina(player, STAMINA_COST)) return rpg.unchanged('Stamina gak cukup. Istirahat dulu dengan *.heal*.');

      rpg.useStamina(player, STAMINA_COST);
      rpg.setCooldown(player, 'mulung');
      const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
      const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
      rpg.addItem(player, reward.item, qty);
      const leveled = rpg.addExp(player, reward.exp);
      player.stats.gather++;


      return {
        text: `🗑️ Kamu mulung dan dapet *${qty} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
      };
    });
  }
};
