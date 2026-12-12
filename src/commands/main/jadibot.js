const { startCheckout, actor, text } = require('../../lib/rental-chat');

module.exports = {
  name: 'jadibot', description: 'Cek langganan atau pilih paket JadiBot', usage: '.jadibot',
  async execute(sock, msg) {
    if (!await startCheckout(sock, msg, { kind: 'jadibot' }) && actor(msg.key)) {
      await text(sock, msg.key.remoteJid, 'Checkout JadiBot belum dibuka.');
    }
  }
};
