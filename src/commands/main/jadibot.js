const { startCheckout, actor, text } = require('../../lib/rental-chat');
const { manage } = require('../../lib/rental-jadibot');

module.exports = {
  name: 'jadibot', description: 'Cek langganan atau pilih paket JadiBot', usage: '.jadibot | .jadibot lanjut <ID order> (DM)',
  async execute(sock, msg, args) {
    if (['lanjut', 'cabut'].includes(args[0])) return manage(sock, msg, args);
    if (!await startCheckout(sock, msg, { kind: 'jadibot' }) && actor(msg.key)) {
      await text(sock, msg.key.remoteJid, 'Checkout JadiBot belum dibuka.');
    }
  }
};
