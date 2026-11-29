const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'job',
  description: 'Liat dan pilih job RPG',
  usage: '.job [pilih <id>]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'job', player => {
      if (args[0] === 'pilih' && args[1]) {
        const jobId = args[1].toLowerCase();
        const job = Object.hasOwn(rpg.JOBS, jobId) ? rpg.JOBS[jobId] : null;
        if (!job) return rpg.unchanged(`Job gak ditemukan. Pilihan: ${Object.keys(rpg.JOBS).join(', ')}`);
        if (player.level < job.unlockLevel) return rpg.unchanged(`Butuh level ${job.unlockLevel} buat jadi ${job.label}.`);
        if (player.job === jobId) return rpg.unchanged(`Kamu udah jadi ${job.label}.`);
        player.job = jobId;

        return { text: `✅ Kamu sekarang ${job.icon} ${job.label}!\n${job.desc}` };
      }

      const lines = Object.entries(rpg.JOBS).map(([id, job]) => `  ✦ ${job.icon} ${job.label} (lvl ${job.unlockLevel}) — ${job.desc}\n    ID: ${id}`);
      return rpg.unchanged([
          theme.section('Job Moonveil World'),
          ...lines,
          theme.sectionClose(),
          `Pilih: *.job pilih <id>*`
        ].join('\n'));
    });
  }
};
