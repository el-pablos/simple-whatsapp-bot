const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'job',
  description: 'Liat dan pilih job RPG',
  usage: '.job [pilih <id>]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    if (args[0] === 'pilih' && args[1]) {
      const jobId = args[1].toLowerCase();
      const job = rpg.JOBS[jobId];
      if (!job) return sock.sendMessage(jid, { text: `Job gak ditemukan. Pilihan: ${Object.keys(rpg.JOBS).join(', ')}` }, { quoted: msg });
      if (player.level < job.unlockLevel) return sock.sendMessage(jid, { text: `Butuh level ${job.unlockLevel} buat jadi ${job.label}.` }, { quoted: msg });
      if (player.job === jobId) return sock.sendMessage(jid, { text: `Kamu udah jadi ${job.label}.` }, { quoted: msg });
      player.job = jobId;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `✅ Kamu sekarang ${job.icon} ${job.label}!\n${job.desc}` }, { quoted: msg });
    }

    const lines = Object.entries(rpg.JOBS).map(([id, job]) => `  ✦ ${job.icon} ${job.label} (lvl ${job.unlockLevel}) — ${job.desc}\n    ID: ${id}`);
    return sock.sendMessage(jid, {
      text: [
        theme.section('Job Moonveil World'),
        ...lines,
        theme.sectionClose(),
        `Pilih: *.job pilih <id>*`
      ].join('\n')
    }, { quoted: msg });
  }
};
