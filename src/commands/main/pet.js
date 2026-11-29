const rpg = require('../../lib/rpg-engine');

const PET_FOOD = { kucing: 'ikan', anjing: 'daging' };
const PET_FEED_EXP = { kucing: 5, anjing: 8 };

module.exports = {
  name: 'pet',
  description: 'Lihat dan kasih makan peliharaan',
  usage: '.pet [feed]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'pet', player => {
      if ((args[0] || '').toLowerCase() === 'feed') {
        if (!player.pet) return rpg.unchanged('Kamu gak punya peliharaan. Beli di *.toko*.');
        const food = PET_FOOD[player.pet];
        if (!food) return rpg.unchanged('Peliharaan ini gak perlu makan khusus.');
        if (!player.inventory?.[food]) return rpg.unchanged(`Butuh ${food} buat kasih makan ${player.pet}.`);
        rpg.removeItem(player, food, 1);
        const exp = PET_FEED_EXP[player.pet] || 5;
        const leveled = rpg.addExp(player, exp);

        return { text: `🐾 Kamu kasih makan ${player.pet} dengan ${food}. +${exp} EXP${leveled ? `\n🎉 Level up!` : ''}` };
      }

      if (!player.pet) return rpg.unchanged('Kamu gak punya peliharaan. Beli di *.toko* (kucing/anjing).');
      return rpg.unchanged(`🐾 Peliharaan kamu: ${player.pet}\nKasih makan: *.pet feed*`);
    });
  }
};
