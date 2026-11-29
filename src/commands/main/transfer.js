const rpg = require('../../lib/rpg-engine');
const { getSender, getTargetJid } = require('../../lib/permissions');

const MAX_TRANSFER = 1000000;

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
    if (!Number.isInteger(amount) || amount <= 0) return sock.sendMessage(jid, { text: 'Jumlah harus angka positif.' }, { quoted: msg });
    if (amount > MAX_TRANSFER) return sock.sendMessage(jid, { text: `Maksimal transfer ${MAX_TRANSFER} MC per transaksi.` }, { quoted: msg });

    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (player.money < amount) return sock.sendMessage(jid, { text: `Saldo gak cukup. Punya ${player.money} MC, mau transfer ${amount} MC.` }, { quoted: msg });

    const recipient = await rpg.getPlayer(target);
    if (!recipient) return sock.sendMessage(jid, { text: 'Penerima belum terdaftar di Moonveil World.' }, { quoted: msg });

    // Atomic: debit sender dulu, verifikasi, baru credit recipient
    const data = await rpg.load();
    if (!data[sender] || data[sender].money < amount) {
      return sock.sendMessage(jid, { text: 'Saldo berubah, transaksi dibatalkan.' }, { quoted: msg });
    }
    if (!data[target]) {
      return sock.sendMessage(jid, { text: 'Penerima belum terdaftar.' }, { quoted: msg });
    }
    data[sender].money -= amount;
    data[target].money += amount;
    await rpg.save(data);

    return sock.sendMessage(jid, {
      text: `✅ Transfer ${amount} MC ke @${target.split('@')[0]} berhasil.\nSaldo: ${data[sender].money} MC`,
      mentions: [target]
    }, { quoted: msg });
  }
};
