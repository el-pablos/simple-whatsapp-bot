const rpg = require('../../lib/rpg-engine');
const { getSender, getTargetJid } = require('../../lib/permissions');

module.exports = {
  name: 'heal',
  description: 'Istirahat pulihkan HP/stamina, atau dokter merawat pemain lain',
  usage: '.heal | .heal @user (dokter only)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    const target = getTargetJid(msg);

    // Dokter merawat pemain lain
    if (target && target !== sender) {
      if (player.job !== 'doc') return sock.sendMessage(jid, { text: 'Merawat pemain lain cuma buat job Dokter. Pilih job: *.job pilih doc*' }, { quoted: msg });
      if (rpg.isOnCooldown(player, 'heal')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'heal'))} lagi.` }, { quoted: msg });
      if (!rpg.hasStamina(player, 15)) return sock.sendMessage(jid, { text: 'Stamina gak cukup buat merawat.' }, { quoted: msg });

      const patient = await rpg.getPlayer(target);
      if (!patient) return sock.sendMessage(jid, { text: 'Target belum terdaftar.' }, { quoted: msg });
      if (patient.hp >= patient.maxHp) return sock.sendMessage(jid, { text: `@${target.split('@')[0]} HP-nya udah penuh.`, mentions: [target] }, { quoted: msg });

      const healAmount = 40 + player.level * 5;
      rpg.heal(patient, healAmount);
      rpg.useStamina(player, 15);
      rpg.setCooldown(player, 'heal');
      const pay = 30 + player.level * 5;
      player.money += pay;
      const leveled = rpg.addExp(player, 15);
      player.stats.heal++;
      await rpg.updatePlayer(sender, player);
      await rpg.updatePlayer(target, patient);

      return sock.sendMessage(jid, {
        text: `🩺 @${sender.split('@')[0]} merawat @${target.split('@')[0]}. HP +${healAmount} (${patient.hp}/${patient.maxHp}).\nDokter dapet +${pay} MC, +15 EXP${leveled ? `\n🎉 Level up! Level ${player.level}` : ''}`,
        mentions: [sender, target]
      }, { quoted: msg });
    }

    // Self-heal (istirahat)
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
