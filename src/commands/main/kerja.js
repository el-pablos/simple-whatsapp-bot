const rpg = require('../../lib/rpg-engine');

// EXP per job: harus cocok sama pesan yang ditampilkan.
const JOB_EXP = { doc: 15, maling: 10, pedagang: 12, penambang: 15, penebang: 15 };

module.exports = {
  name: 'kerja',
  description: 'Kerja sesuai job (cooldown 4 jam)',
  usage: '.kerja',
  execute(sock, msg) {
    return rpg.command(sock, msg, 'kerja', player => {
      if (!player.job) return rpg.unchanged('Kamu belum pilih job. Ketik *.job* dulu.');
      if (rpg.isOnCooldown(player, 'kerja')) return rpg.unchanged(`⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'kerja'))} lagi.`);
      if (!rpg.hasStamina(player, 20)) return rpg.unchanged('Stamina gak cukup.');

      rpg.useStamina(player, 20);
      rpg.setCooldown(player, 'kerja');
      let pay = 50 + player.level * 10;
      const expGain = JOB_EXP[player.job] || 12;
      let result = '';

      if (player.job === 'doc') {
        pay += 30;
        result = `🩺 Kamu merawat pasien virtual. +${pay} MC, +${expGain} EXP`;
      } else if (player.job === 'maling') {
        const stolen = Math.floor(Math.random() * 50) + 10;
        pay += stolen;
        result = `🥷 Kamu "bekerja" sebagai maling simulator. +${pay} MC, +${expGain} EXP (simulasi, bukan nyata)`;
      } else if (player.job === 'pedagang') {
        pay += 20;
        result = `🧳 Kamu dagang di pasar. +${pay} MC, +${expGain} EXP`;
      } else if (player.job === 'penambang') {
        rpg.addItem(player, 'batu', 2);
        result = `⛏️ Kamu kerja di tambang. +${pay} MC, +2 🪨 batu, +${expGain} EXP`;
      } else if (player.job === 'penebang') {
        rpg.addItem(player, 'kayu', 2);
        result = `🪓 Kamu kerja tebang pohon. +${pay} MC, +2 🪵 kayu, +${expGain} EXP`;
      }

      player.money += pay;
      const leveled = rpg.addExp(player, expGain);
      if (leveled) result += `\n🎉 Level up! Sekarang level ${player.level}`;
      player.stats.trade++;

      return { text: result };
    });
  }
};
