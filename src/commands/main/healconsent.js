const rpg = require('../../lib/rpg-engine');

module.exports = {
  name: 'healconsent',
  description: 'Atur persetujuan dirawat dokter (on/off)',
  usage: '.healconsent [on|off]',
  execute(sock, msg, args) {
    return rpg.command(sock, msg, 'healconsent', player => {
      const mode = args[0]?.toLowerCase();
      if (args.length > 1 || (mode && !['on', 'off'].includes(mode))) return rpg.unchanged('Format: *.healconsent [on|off]*');
      player.healConsent = mode ? mode === 'on' : !player.healConsent;
      return { text: `🩺 Persetujuan dirawat: ${player.healConsent ? 'AKTIF' : 'NONAKTIF'}` };
    });
  }
};
