const rpg = require('../../lib/rpg-engine');
const { getSender, getTargetJid } = require('../../lib/permissions');

module.exports = {
  name: 'transfer',
  description: 'Kirim Mooncoin ke pemain lain',
  usage: '.transfer @user <jumlah>',
  aliases: ['kirimmc', 'bayar'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const target = getTargetJid(msg);
    const amount = parseInt(args.find(a => /^\d+$/.test(a))) || 0;

    if (!target) return sock.sendMessage(jid, { text: 'Tag orang yang mau dikirimin MC.' }, { quoted: msg });
    if (amount <= 0) return sock.sendMessage(jid, { text: 'Jumlah harus angka positif.' }, { quoted: msg });

    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (player.money < amount) return sock.sendMessage(jid, { text: `Saldo gak cukup. Punya ${player.money} MC, mau transfer ${amount} MC.` }, { quoted: msg });

    const recipient = await rpg.getPlayer(target);
    if (!recipient) return sock.sendMessage(jid, { text: 'Penerima belum terdaftar di Moonveil World.' }, { quoted: msg });

    // Atomic: debit sender, credit recipient
    player.money -= amount;
    recipient.money += amount;
    await rpg.updatePlayer(sender, player);
    await rpg.updatePlayer(target, recipient);

    return sock.sendMessage(jid, {
      text: `✅ Transfer ${amount} MC ke @${target.split('@')[0]} berhasil.\nSaldo: ${player.money} MC`,
      mentions: [target]
    }, { quoted: msg });
  }
};
