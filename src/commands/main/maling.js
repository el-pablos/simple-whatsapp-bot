const rpg = require('../../lib/rpg-engine');
const { getTargetJid, mentionJid } = require('../../lib/permissions');

module.exports = {
  name: 'maling',
  description: 'Curi Mooncoin dari pemain lain (simulasi, target wajib opt-in)',
  usage: '.maling @user',
  execute(sock, msg, args) {
    const target = getTargetJid(msg);
    return rpg.command(sock, msg, 'maling', (player, state, _meta, sender) => {
      if (!target) return rpg.unchanged('Tag target yang mau dicuri.');
      if (target === sender) return rpg.unchanged('Gak bisa curi dari diri sendiri.');
      if (rpg.isOnCooldown(player, 'maling')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'maling'))} lagi.`);
      if (player.level < 3) return rpg.unchanged('Butuh minimal level 3 buat maling.');
      if (!Object.hasOwn(state, target)) return rpg.unchanged('Target belum terdaftar.');
      const victim = state[target];
      if (!victim.stealOptIn) return rpg.unchanged(`🛡️ ${mentionJid(target)} belum opt-in buat dijadiin target maling. Target harus ketik *.stealoptin* dulu.`, { mentions: [target] });
      if (victim.money < 10) return rpg.unchanged('Target gak punya MC cukup buat dicuri.');

      rpg.setCooldown(player, 'maling');
      if (Math.random() < rpg.STEAL_FAIL_CHANCE) {
        player.stats.steal++;
        return { text: `🥷 Kamu gagal nyolong dari ${mentionJid(target)}. Ketahuan!`, mentions: [target] };
      }

      const stolen = Math.min(rpg.MAX_STEAL, Math.floor(Math.random() * 30) + 10, victim.money);
      player.money += stolen;
      victim.money -= stolen;
      player.stats.steal++;
      return { text: `🥷 Kamu berhasil nyolong ${stolen} MC dari ${mentionJid(target)}! (simulasi RPG, batas ${rpg.MAX_STEAL} MC)`, mentions: [target] };
    });
  }
};
