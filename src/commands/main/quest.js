const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const QUESTS = [
  { id: 'gather5', desc: 'Kumpulkan 5 kayu', check: p => (p.inventory?.kayu || 0) >= 5, reward: { money: 100, exp: 30 }, claim: p => rpg.removeItem(p, 'kayu', 5) },
  { id: 'mine3', desc: 'Kumpulkan 3 batu', check: p => (p.inventory?.batu || 0) >= 3, reward: { money: 80, exp: 25 }, claim: p => rpg.removeItem(p, 'batu', 3) },
  { id: 'fish2', desc: 'Kumpulkan 2 ikan', check: p => (p.inventory?.ikan || 0) >= 2, reward: { money: 60, exp: 20 }, claim: p => rpg.removeItem(p, 'ikan', 2) },
  { id: 'hunt1', desc: 'Kumpulkan 1 taring', check: p => (p.inventory?.taring || 0) >= 1, reward: { money: 150, exp: 40 }, claim: p => rpg.removeItem(p, 'taring', 1) }
];

module.exports = {
  name: 'quest',
  description: 'Lihat dan klaim quest RPG',
  usage: '.quest [claim <id>]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    if (args[0] === 'claim' && args[1]) {
      const q = QUESTS.find(q => q.id === args[1].toLowerCase());
      if (!q) return sock.sendMessage(jid, { text: 'Quest gak ditemukan.' }, { quoted: msg });
      if (!q.check(player)) return sock.sendMessage(jid, { text: `Quest belum selesai. ${q.desc}.` }, { quoted: msg });
      q.claim(player);
      player.money += q.reward.money;
      const leveled = rpg.addExp(player, q.reward.exp);
      player.stats.quest++;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `✅ Quest selesai: ${q.desc}\n+${q.reward.money} MC, +${q.reward.exp} EXP${leveled ? `\n🎉 Level up!` : ''}` }, { quoted: msg });
    }

    const lines = QUESTS.map(q => {
      const done = q.check(player);
      return `  ${done ? '✅' : '⬜'} ${q.id} — ${q.desc} (+${q.reward.money} MC, +${q.reward.exp} EXP)`;
    });
    return sock.sendMessage(jid, { text: `Quest tersedia:\n${lines.join('\n')}\n\nKlaim: *.quest claim <id>*` }, { quoted: msg });
  }
};
