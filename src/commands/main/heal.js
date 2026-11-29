const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'heal',
  description: 'Istirahat, pulihkan HP dan stamina (cooldown 1 jam)',
  usage: '.heal',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketak *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'heal')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'heal'))} lagi.` }, { quoted: msg });

    const hpHeal = Math.floor(player.maxHp * 0.5);
    const stamHeal = Math.floor(player.maxStamina * 0.5);
    rpg.heal(player, hpHeal);
    player.stamina = Math.min(player.maxStamina, player.stamina + stamHeal);
    rpg.setCooldown(player, 'heal');
    player.stats.heal++;
    await rpg.updatePlayer(sender, player);

    return sock.sendMessage(jid, {
      text: `💚 Kamu istirahat. HP +${hpHeal} (${player.hp}/${player.maxHp}), Stamina +${stamHeal} (${player.stamina}/${player.maxStamina})`
    }, { quoted: msg });
  }
};
