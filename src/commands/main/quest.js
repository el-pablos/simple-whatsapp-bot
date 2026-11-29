const rpg = require('../../lib/rpg-engine');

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
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'quest', player => {
      if (args[0] === 'claim' && args[1]) {
        const q = QUESTS.find(q => q.id === args[1].toLowerCase());
        if (!q) return rpg.unchanged('Quest gak ditemukan.');
        if (!q.check(player)) return rpg.unchanged(`Quest belum selesai. ${q.desc}.`);
        q.claim(player);
        player.money += q.reward.money;
        const leveled = rpg.addExp(player, q.reward.exp);
        player.stats.quest++;

        return { text: `✅ Quest selesai: ${q.desc}\n+${q.reward.money} MC, +${q.reward.exp} EXP${leveled ? `\n🎉 Level up!` : ''}` };
      }

      const lines = QUESTS.map(q => {
        const done = q.check(player);
        return `  ${done ? '✅' : '⬜'} ${q.id} — ${q.desc} (+${q.reward.money} MC, +${q.reward.exp} EXP)`;
      });
      return rpg.unchanged(`Quest tersedia:\n${lines.join('\n')}\n\nKlaim: *.quest claim <id>*`);
    });
  }
};
