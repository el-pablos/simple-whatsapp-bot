const rpg = require('../../lib/rpg-engine');
const { getSender, getTargetJid, mentionJid } = require('../../lib/permissions');

module.exports = {
  name: 'heal',
  description: 'Istirahat pulihkan HP/stamina, atau dokter merawat pemain lain',
  usage: '.heal | .heal @user (dokter only)',
  execute(sock, msg, args) {
    const target = getTargetJid(msg);
    return rpg.command(sock, msg, 'heal', (player, state, _meta, sender) => {
      // Dokter merawat pemain lain (persetujuan wajib: pasien harus full opt-in? tidak — pasien cukup terdaftar,
      // tapi dokter butuh job doc + cooldown + stamina; pasien HP-nya harus kurang.)
      if (target && target !== sender) {
        if (player.job !== 'doc') return rpg.unchanged('Merawat pemain lain cuma buat job Dokter. Pilih job: *.job pilih doc*');
        if (rpg.isOnCooldown(player, 'heal')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'heal'))} lagi.`);
        if (!rpg.hasStamina(player, 15)) return rpg.unchanged('Stamina gak cukup buat merawat.');
        if (!Object.hasOwn(state, target)) return rpg.unchanged('Target belum terdaftar.');
        const patient = state[target];
        if (!patient) return rpg.unchanged('Target belum terdaftar.');
        if (!patient.healConsent) return rpg.unchanged(`${mentionJid(target)} belum setuju dirawat. Target harus ketik *.healconsent on* dulu.`, { mentions: [target] });
        if (patient.hp >= patient.maxHp) return rpg.unchanged(`${mentionJid(target)} HP-nya udah penuh.`, { mentions: [target] });

        const before = patient.hp;
        const healAmount = 40 + player.level * 5;
        rpg.heal(patient, healAmount);
        rpg.useStamina(player, 15);
        rpg.setCooldown(player, 'heal');
        const pay = 30 + player.level * 5;
        player.money += pay;
        const leveled = rpg.addExp(player, 15);
        player.stats.heal++;
        return {
          text: `🩺 ${mentionJid(sender)} merawat ${mentionJid(target)}. HP +${patient.hp - before} (${patient.hp}/${patient.maxHp}).\nDokter dapet +${pay} MC, +15 EXP${leveled ? `\n🎉 Level up! Level ${player.level}` : ''}`,
          mentions: [sender, target]
        };
      }

      // Self-heal (istirahat)
      if (rpg.isOnCooldown(player, 'heal')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'heal'))} lagi.`);
      const hpHeal = Math.floor(player.maxHp * 0.5);
      const stamHeal = Math.floor(player.maxStamina * 0.5);
      rpg.heal(player, hpHeal);
      player.stamina = Math.min(player.maxStamina, player.stamina + stamHeal);
      rpg.setCooldown(player, 'heal');
      player.stats.heal++;
      return { text: `💚 Kamu istirahat. HP +${hpHeal} (${player.hp}/${player.maxHp}), Stamina +${stamHeal} (${player.stamina}/${player.maxStamina})` };
    });
  }
};
