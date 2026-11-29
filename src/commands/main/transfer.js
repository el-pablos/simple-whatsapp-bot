const rpg = require('../../lib/rpg-engine');
const tx = require('../../lib/rpg-transaction');
const { getSender, getTargetJid } = require('../../lib/permissions');

module.exports = {
  name: 'transfer',
  description: 'Kirim Mooncoin ke pemain lain (atomic)',
  usage: '.transfer @user <jumlah>',
  aliases: ['kirimmc', 'bayar'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const target = getTargetJid(msg);
    const amount = rpg.validateAmount(args.find(a => /^\d+$/.test(a)));

    if (!target) return sock.sendMessage(jid, { text: 'Tag orang yang mau dikirimin MC.' }, { quoted: msg });
    if (!amount) return sock.sendMessage(jid, { text: 'Jumlah harus angka bulat positif (1-1000000).' }, { quoted: msg });

    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (player.money < amount) return sock.sendMessage(jid, { text: `Saldo gak cukup. Punya ${player.money} MC, mau transfer ${amount} MC.` }, { quoted: msg });

    const recipient = await rpg.getPlayer(target);
    if (!recipient) return sock.sendMessage(jid, { text: 'Penerima belum terdaftar di Moonveil World.' }, { quoted: msg });

    // Atomic transaction dengan locking
    try {
      const result = await tx.atomic('rpgUser', [sender, target], `transfer-${sender}-${target}-${Date.now()}`, (data) => {
        if (!data[sender] || data[sender].money < amount) throw new Error('Saldo berubah.');
        if (!data[target]) throw new Error('Penerima gak ada.');
        data[sender].money -= amount;
        data[target].money += amount;
        return { senderBalance: data[sender].money, recipientBalance: data[target].money };
      });
      return sock.sendMessage(jid, { text: `✅ Transfer ${amount} MC ke @${target.split('@')[0]} berhasil.\nSaldo: ${result.senderBalance} MC`, mentions: [target] }, { quoted: msg });
    } catch (error) {
      return sock.sendMessage(jid, { text: `❌ Transfer gagal: ${error.message}` }, { quoted: msg });
    }
  }
};
