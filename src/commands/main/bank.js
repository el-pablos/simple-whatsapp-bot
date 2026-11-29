const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'bank',
  description: 'Simpan/tarik Mooncoin di bank',
  usage: '.bank [simpan|tarik] <jumlah>',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'bank', player => {
      const sub = (args[0] || '').toLowerCase();
      const amount = rpg.validateAmount(args[1]);

      if (args.length > 2) return rpg.unchanged('Format: *.bank [simpan|tarik] <jumlah>*');
      if (sub === 'simpan') {
        if (!amount) return rpg.unchanged('Jumlah harus angka bulat positif (1-1000000 MC).');
        if (player.money < amount) return rpg.unchanged(`Saldo gak cukup. Punya ${player.money} MC.`);
        player.money -= amount;
        player.bank += amount;

        return { text: `🏦 Simpan ${amount} MC. Bank: ${player.bank} MC | Dompet: ${player.money} MC` };
      }

      if (sub === 'tarik') {
        if (!amount) return rpg.unchanged('Jumlah harus angka bulat positif (1-1000000 MC).');
        if (player.bank < amount) return rpg.unchanged(`Bank gak cukup. Bank: ${player.bank} MC.`);
        player.bank -= amount;
        player.money += amount;

        return { text: `🏦 Tarik ${amount} MC. Bank: ${player.bank} MC | Dompet: ${player.money} MC` };
      }

      return rpg.unchanged([theme.section('Bank Moonveil'), `  ✦ Dompet: ${player.money} MC`, `  ✦ Bank: ${player.bank || 0} MC`, theme.sectionClose(), `Simpan: *.bank simpan <jumlah>*`, `Tarik: *.bank tarik <jumlah>*`].join('\n'));
    });
  }
};
