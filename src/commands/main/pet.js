const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const PET_FOOD = { kucing: 'ikan', anjing: 'daging' };
const PET_FEED_EXP = { kucing: 5, anjing: 8 };

module.exports = {
  name: 'pet',
  description: 'Lihat dan kasih makan peliharaan',
  usage: '.pet [feed]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    if ((args[0] || '').toLowerCase() === 'feed') {
      if (!player.pet) return sock.sendMessage(jid, { text: 'Kamu gak punya peliharaan. Beli di *.toko*.' }, { quoted: msg });
      const food = PET_FOOD[player.pet];
      if (!food) return sock.sendMessage(jid, { text: 'Peliharaan ini gak perlu makan khusus.' }, { quoted: msg });
      if (!player.inventory?.[food]) return sock.sendMessage(jid, { text: `Butuh ${food} buat kasih makan ${player.pet}.` }, { quoted: msg });
      rpg.removeItem(player, food, 1);
      const exp = PET_FEED_EXP[player.pet] || 5;
      const leveled = rpg.addExp(player, exp);
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `🐾 Kamu kasih makan ${player.pet} dengan ${food}. +${exp} EXP${leveled ? `\n🎉 Level up!` : ''}` }, { quoted: msg });
    }

    if (!player.pet) return sock.sendMessage(jid, { text: 'Kamu gak punya peliharaan. Beli di *.toko* (kucing/anjing).' }, { quoted: msg });
    return sock.sendMessage(jid, { text: `🐾 Peliharaan kamu: ${player.pet}\nKasih makan: *.pet feed*` }, { quoted: msg });
  }
};
