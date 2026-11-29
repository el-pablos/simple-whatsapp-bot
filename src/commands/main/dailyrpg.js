const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'dailyrpg',
  description: 'Klaim hadiah harian RPG (cooldown 24 jam)',
  usage: '.dailyrpg',
  aliases: ['claimrpg', 'clmrpg'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'daily')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'daily'))} lagi buat klaim harian.` }, { quoted: msg });

    const reward = 50 + player.level * 5;
    player.money += reward;
    rpg.addExp(player, 20);
    rpg.setCooldown(player, 'daily');
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `🎁 Klaim harian: +${reward} MC, +20 EXP!\nSaldo: ${player.money} MC | Level: ${player.level}`
    }, { quoted: msg });
  }
};
