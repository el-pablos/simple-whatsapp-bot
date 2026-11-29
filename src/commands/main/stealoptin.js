const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'stealoptin',
  description: 'Opt-in/opt-out jadi target maling RPG',
  usage: '.stealoptin [on|off]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'stealoptin', player => {
      const mode = args[0]?.toLowerCase();
      if (args.length > 1 || (mode && !['on', 'off'].includes(mode))) return rpg.unchanged('Format: *.stealoptin [on|off]*');
      player.stealOptIn = mode ? mode === 'on' : !player.stealOptIn;

      return {
        text: player.stealOptIn
          ? '🛡️ Kamu sekarang *opt-in* buat dijadiin target maling. Maling bisa nyolong MC kamu (max 50 per aksi). Ketik *.stealoptin* lagi buat matiin.'
          : '✅ Kamu *opt-out* dari maling. Maling gak bisa nyolong dari kamu lagi.'
      };
    });
  }
};
