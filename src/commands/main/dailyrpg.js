const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'dailyrpg',
  description: 'Klaim hadiah harian RPG (cooldown 24 jam)',
  usage: '.dailyrpg',
  aliases: ['claimrpg', 'clmrpg'],
  execute(sock, msg) {
    return rpg.command(sock, msg, 'dailyrpg', player => {
      if (rpg.isOnCooldown(player, 'daily')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'daily'))} lagi buat klaim harian.`);

      const reward = 50 + player.level * 5;
      player.money += reward;
      rpg.addExp(player, 20);
      rpg.setCooldown(player, 'daily');


      return {
        text: `🎁 Klaim harian: +${reward} MC, +20 EXP!\nSaldo: ${player.money} MC | Level: ${player.level}`
      };
    });
  }
};
