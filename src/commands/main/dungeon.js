const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'dungeon',
  description: 'Masuk dungeon, hadapi musuh, dapat hadiah (cooldown 6 jam)',
  usage: '.dungeon',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'dungeon')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'dungeon'))} lagi.` }, { quoted: msg });
    if (player.hp < 50) return sock.sendMessage(jid, { text: 'HP terlalu rendah buat dungeon. Heal dulu: *.heal*' }, { quoted: msg });

    rpg.setCooldown(player, 'dungeon');
    const enemyHp = 50 + player.level * 20;
    const playerDmg = 20 + player.level * 5 + (player.equipment?.sword ? 30 : 0);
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
      rpg.addExp(player, 50 + player.level * 10);
      player.wins++;
      player.streak++;
      result = `🏰 Kamu ngalahin monster dungeon!\n+${reward} MC, +${50 + player.level * 10} EXP\nHP: ${hp}/${player.maxHp}`;
    } else {
      player.hp = Math.max(1, hp);
      player.losses++;
      player.streak = 0;
      result = `💀 Kamu kalah di dungeon...\nHP: ${player.hp}/${player.maxHp}\nCoba lagi setelah heal.`;
    }

    player.stats.quest++;
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, { text: result }, { quoted: msg });
  }
};
