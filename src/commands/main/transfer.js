const rpg = require('../../lib/rpg-engine');
const { getTargetJid, mentionJid } = require('../../lib/permissions');

module.exports = {
  name: 'transfer',
  description: 'Kirim Mooncoin ke pemain lain (atomic)',
  usage: '.transfer @user <jumlah>',
  aliases: ['kirimmc', 'bayar'],
  execute(sock, msg, args) {
    const target = getTargetJid(msg);
    const input = args.length === 1 ? args[0] : args.length === 2 && /^@\S+$/.test(args[0]) ? args[1] : undefined;
    const amount = rpg.validateAmount(input);
    return rpg.command(sock, msg, 'transfer', (player, state, _meta, sender) => {
      if (!target) return rpg.unchanged('Tag orang yang mau dikirimin MC.');
      if (target === sender) return rpg.unchanged('Transfer ke diri sendiri ditolak.');
      if (amount === null) return rpg.unchanged('Jumlah harus angka bulat positif (1-1000000).');
      if (player.money < amount) return rpg.unchanged(`Saldo gak cukup. Punya ${player.money} MC, mau transfer ${amount} MC.`);
      if (!Object.hasOwn(state, target)) return rpg.unchanged('Penerima belum terdaftar di Moonveil World.');
      player.money -= amount;
      state[target].money += amount;
      return { text: `✅ Transfer ${amount} MC ke ${mentionJid(target)} berhasil.\nSaldo: ${player.money} MC`, mentions: [target] };
    });
  }
};
