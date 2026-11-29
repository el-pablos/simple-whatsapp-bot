const rpg = require('../../lib/rpg-engine');
const tx = require('../../lib/rpg-transaction');
const { getSender, getTargetJid } = require('../../lib/permissions');

module.exports = {
  name: 'maling',
  description: 'Curi Mooncoin dari pemain lain (simulasi, target wajib opt-in)',
  usage: '.maling @user',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const target = getTargetJid(msg);
    if (!target) return sock.sendMessage(jid, { text: 'Tag target yang mau dicuri.' }, { quoted: msg });
    if (target === sender) return sock.sendMessage(jid, { text: 'Gak bisa curi dari diri sendiri.' }, { quoted: msg });

    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'maling')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'maling'))} lagi.` }, { quoted: msg });
    if (player.level < 3) return sock.sendMessage(jid, { text: 'Butuh minimal level 3 buat maling.' }, { quoted: msg });

    const victim = await rpg.getPlayer(target);
    if (!victim) return sock.sendMessage(jid, { text: 'Target belum terdaftar.' }, { quoted: msg });
    if (!victim.stealOptIn) return sock.sendMessage(jid, { text: `🛡️ @${target.split('@')[0]} belum opt-in buat dijadiin target maling. Target harus ketik *.stealoptin* dulu.`, mentions: [target] }, { quoted: msg });
    if (victim.money < 10) return sock.sendMessage(jid, { text: 'Target gak punya MC cukup buat dicuri.' }, { quoted: msg });

    rpg.setCooldown(player, 'maling');
    if (Math.random() < rpg.STEAL_FAIL_CHANCE) {
      player.stats.steal++;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `🥷 Kamu gagal nyolong dari @${target.split('@')[0]}. Ketahuan!`, mentions: [target] }, { quoted: msg });
    }

    // Atomic steal transaction
    try {
      const result = await tx.atomic('rpgUser', [sender, target], `steal-${sender}-${target}-${Date.now()}`, (data) => {
        const v = data[target];
        const p = data[sender];
        if (!v || !v.stealOptIn) throw new Error('Target gak opt-in.');
        const stolen = Math.min(rpg.MAX_STEAL, Math.floor(Math.random() * 30) + 10, v.money);
        p.money += stolen;
        v.money -= stolen;
        p.stats.steal = (p.stats.steal || 0) + 1;
        return { stolen, thiefBalance: p.money };
      });
      await rpg.updatePlayer(sender, player); // save cooldown
      return sock.sendMessage(jid, { text: `🥷 Kamu berhasil nyolong ${result.stolen} MC dari @${target.split('@')[0]}! (simulasi RPG, batas ${rpg.MAX_STEAL} MC)`, mentions: [target] }, { quoted: msg });
    } catch (error) {
      return sock.sendMessage(jid, { text: `❌ Maling gagal: ${error.message}` }, { quoted: msg });
    }
  }
};
