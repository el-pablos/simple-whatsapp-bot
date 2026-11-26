const activity = require('../../lib/group-activity');
const { getSender, getTargetJid, isGroup, mentionJid } = require('../../lib/permissions');
const config = require('../../../config');

module.exports = {
  name: 'count',
  description: 'Lihat jumlah chat member dan peringkat pesan di grup ini',
  usage: `${config.commandPrefix}count [@member atau reply] | ${config.commandPrefix}count top [1-20]`,
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const reply = (text, mentions = []) => sock.sendMessage(jid, { text, mentions }, { quoted: msg });
    if (!isGroup(jid)) return reply('Statistik pesan hanya tersedia di grup.');

    const usage = `Cara pakai: ${config.commandPrefix}count [@member atau reply] | ${config.commandPrefix}count top [1-20]`;
    if (args[0]?.toLowerCase() === 'top') {
      if (args.length > 2 || (args[1] && !/^(?:[1-9]|1\d|20)$/.test(args[1]))) return reply(usage);
      const top = (await activity.forGroup(jid)).slice(0, Number(args[1] || 10));
      if (!top.length) return reply('Belum ada pesan tercatat di grup ini.');
      return reply(`*Peringkat pesan di grup ini*\n${top.map(([id, n], i) => `${i + 1}. ${mentionJid(id)}: ${n} pesan`).join('\n')}`, top.map(([id]) => id));
    }

    const target = getTargetJid(msg, []) || (!args.length ? getSender(msg) : '');
    if (!target || !/^\d+@(?:s\.whatsapp\.net|lid)$/.test(target)) return reply(usage);
    const count = await activity.forMember(jid, target);
    return reply(`${mentionJid(target)}: ${count} pesan\nDihitung sejak fitur ini aktif di grup.`, [target]);
  }
};
