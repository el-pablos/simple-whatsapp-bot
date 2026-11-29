const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'stealoptin',
  description: 'Opt-in/opt-out jadi target maling RPG',
  usage: '.stealoptin',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    player.stealOptIn = !player.stealOptIn;
    await rpg.updatePlayer(sender, player);
    return sock.sendMessage(jid, {
      text: player.stealOptIn
        ? '🛡️ Kamu sekarang *opt-in* buat dijadiin target maling. Maling bisa nyolong MC kamu (max 50 per aksi). Ketik *.stealoptin* lagi buat matiin.'
        : '✅ Kamu *opt-out* dari maling. Maling gak bisa nyolong dari kamu lagi.'
    }, { quoted: msg });
  }
};
