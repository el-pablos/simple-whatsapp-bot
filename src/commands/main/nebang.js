const rpg = require('../../lib/rpg-engine');

const STAMINA_COST = 15;
const REWARDS = [
  { item: 'kayu', min: 2, max: 5, exp: 10 },
  { item: 'kayu', min: 3, max: 7, exp: 15 }
];

module.exports = {
  name: 'nebang',
  description: 'Tebang pohon, dapat kayu (cooldown 1 jam)',
  usage: '.nebang',
  execute(sock, msg) {
    return rpg.command(sock, msg, 'nebang', player => {
      if (rpg.isOnCooldown(player, 'nebang')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'nebang'))} lagi.`);
      if (!rpg.hasStamina(player, STAMINA_COST)) return rpg.unchanged('Stamina gak cukup. Istirahat dulu dengan *.heal*.');

      rpg.useStamina(player, STAMINA_COST);
      rpg.setCooldown(player, 'nebang');
      const reward = REWARDS[Math.floor(Math.random() * REWARDS.length)];
      const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
      const bonus = player.job === 'penebang' ? Math.ceil(qty * 0.5) : 0;
      const total = qty + bonus;
      rpg.addItem(player, reward.item, total);
      const leveled = rpg.addExp(player, reward.exp);
      player.stats.gather++;


      return {
        text: `🪓 Kamu nebang pohon dan dapet *${total} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${bonus ? ` (bonus job: +${bonus})` : ''}${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
      };
    });
  }
};
