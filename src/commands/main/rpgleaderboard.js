const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'rpgleaderboard',
  description: 'Peringkat pemain Moonveil World',
  usage: '.rpgleaderboard [limit]',
  aliases: ['rpglb'],
  async execute(sock, msg, args) {
    const limit = Math.min(parseInt(args[0]) || 10, 20);
    const data = await rpg.load();
    const players = Object.entries(data)
      .filter(([_, p]) => p.registered)
      .map(([jid, p]) => ({ jid, level: p.level, exp: p.exp, money: p.money, wins: p.wins }))
      .sort((a, b) => (b.level * 1000 + b.exp) - (a.level * 1000 + a.exp))
      .slice(0, limit);

    if (!players.length) return sock.sendMessage(msg.key.remoteJid, { text: 'Belum ada pemain terdaftar.' }, { quoted: msg });

    const lines = players.map((p, i) => `  ${i + 1}. @${p.jid.split('@')[0]} — Lv.${p.level} | ${p.money} MC | ${p.wins}W`);
    return sock.sendMessage(msg.key.remoteJid, {
      text: [
        theme.section('Leaderboard Moonveil'),
        ...lines,
        theme.sectionClose()
      ].join('\n'),
      mentions: players.map(p => p.jid)
    }, { quoted: msg });
  }
};
