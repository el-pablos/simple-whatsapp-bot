const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'dungeon',
  description: 'Masuk dungeon, hadapi musuh, dapat hadiah (cooldown 6 jam)',
  usage: '.dungeon',
  execute(sock, msg) {
    return rpg.command(sock, msg, 'dungeon', player => {
      if (rpg.isOnCooldown(player, 'dungeon')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'dungeon'))} lagi.`);
      if (player.hp < 50) return rpg.unchanged('HP terlalu rendah buat dungeon. Heal dulu: *.heal*');

      rpg.setCooldown(player, 'dungeon');
      const enemyHp = 50 + player.level * 20;
      const playerDmg = 20 + player.level * 5 + (player.equipment?.weapon === 'sword' ? 30 : 0);
      const enemyDmg = 15 + player.level * 3;
      let hp = player.hp;
      let enemy = enemyHp;
      let rounds = 0;

      while (hp > 0 && enemy > 0 && rounds < 10) {
        enemy -= playerDmg + Math.floor(Math.random() * 10);
        if (enemy <= 0) break;
        hp -= enemyDmg + Math.floor(Math.random() * 8);
        rounds++;
      }

      let result;
      if (hp > 0 && enemy <= 0) {
        const reward = 200 + player.level * 50;
        player.money += reward;
        const exp = 50 + player.level * 10;
        player.hp = hp;
        rpg.addExp(player, exp);
        player.wins++;
        player.streak++;
        result = `🏰 Kamu ngalahin monster dungeon!\n+${reward} MC, +${exp} EXP\nHP: ${player.hp}/${player.maxHp}`;
      } else {
        player.hp = Math.max(1, hp);
        player.losses++;
        player.streak = 0;
        result = `💀 Kamu kalah di dungeon...\nHP: ${player.hp}/${player.maxHp}\nCoba lagi setelah heal.`;
      }

      player.stats.quest++;

      return { text: result };
    });
  }
};
