const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

const MAX_AMOUNT = 1000000;

function validateAmount(input) {
  const amount = parseInt(input);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) return null;
  return amount;
}

module.exports = {
  name: 'bank',
  description: 'Simpan/tarik Mooncoin di bank',
  usage: '.bank [simpan|tarik] <jumlah>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });

    if (!player.bank) player.bank = 0;
    const sub = (args[0] || '').toLowerCase();
    const amount = validateAmount(args[1]);

    if (sub === 'simpan') {
      if (!amount) return sock.sendMessage(jid, { text: `Jumlah gak valid (1-${MAX_AMOUNT} MC).` }, { quoted: msg });
      if (player.money < amount) return sock.sendMessage(jid, { text: `Saldo gak cukup. Punya ${player.money} MC.` }, { quoted: msg });
      player.money -= amount;
      player.bank += amount;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `🏦 Simpan ${amount} MC. Bank: ${player.bank} MC | Dompet: ${player.money} MC` }, { quoted: msg });
    }

    if (sub === 'tarik') {
      if (!amount) return sock.sendMessage(jid, { text: `Jumlah gak valid (1-${MAX_AMOUNT} MC).` }, { quoted: msg });
      if (player.bank < amount) return sock.sendMessage(jid, { text: `Bank gak cukup. Bank: ${player.bank} MC.` }, { quoted: msg });
      player.bank -= amount;
      player.money += amount;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `🏦 Tarik ${amount} MC. Bank: ${player.bank} MC | Dompet: ${player.money} MC` }, { quoted: msg });
    }

    return sock.sendMessage(jid, {
      text: [
        theme.section('Bank Moonveil'),
        `  ✦ Dompet: ${player.money} MC`,
        `  ✦ Bank: ${player.bank || 0} MC`,
        theme.sectionClose(),
        `Simpan: *.bank simpan <jumlah>*`,
        `Tarik: *.bank tarik <jumlah>*`
      ].join('\n')
    }, { quoted: msg });
  }
};
