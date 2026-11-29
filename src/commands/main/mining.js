const rpg = require('../../lib/rpg-engine');

const STAMINA_COST = 20;
const REWARDS = [
  { item: 'batu', min: 2, max: 5, exp: 10 },
  { item: 'coal', min: 1, max: 3, exp: 12 },
  { item: 'emas', min: 1, max: 2, exp: 25 },
  { item: 'permata', min: 1, max: 1, exp: 50 }
];
const RARITY = [50, 30, 15, 5]; // weight

module.exports = {
  name: 'mining',
  description: 'Tambang batu/emas/permata (cooldown 2 jam)',
  usage: '.mining',
  execute(sock, msg) {
    return rpg.command(sock, msg, 'mining', player => {
      if (rpg.isOnCooldown(player, 'mining')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'mining'))} lagi.`);
      if (!rpg.hasStamina(player, STAMINA_COST)) return rpg.unchanged('Stamina gak cukup. Istirahat dulu dengan *.heal*.');

      rpg.useStamina(player, STAMINA_COST);
      rpg.setCooldown(player, 'mining');
      const roll = Math.random() * RARITY.reduce((a, b) => a + b, 0);
      let acc = 0, idx = 0;
      for (let i = 0; i < RARITY.length; i++) { acc += RARITY[i]; if (roll <= acc) { idx = i; break; } }
      const reward = REWARDS[idx];
      const qty = Math.floor(Math.random() * (reward.max - reward.min + 1)) + reward.min;
      const bonus = player.job === 'penambang' ? Math.ceil(qty * 0.5) : 0;
      const total = qty + bonus;
      rpg.addItem(player, reward.item, total);
      const leveled = rpg.addExp(player, reward.exp);
      player.stats.gather++;


      return {
        text: `⛏️ Kamu mining dan dapet *${total} ${rpg.RESOURCES[reward.item].icon} ${reward.item}* (+${reward.exp} EXP)${bonus ? ` (bonus job: +${bonus})` : ''}${leveled ? `\n🎉 Level up! Sekarang level ${player.level}` : ''}`
      };
    });
  }
};
