const { addPoint } = require('./points');

const TRUTHS = [
  'Apa hal paling memalukan yang pernah kamu alami?',
  'Siapa orang yang paling kamu benci dan kenapa?',
  'Apa rahasia yang belum pernah kamu kasih tau ke siapa pun?',
  'Pernah bohong ke orang tua? Tentang apa?',
  'Apa ketakutan terbesar kamu?'
];
const DARES = [
  'Kirim voice note nyanyi lagu nasional.',
  'Ganti bio WA kamu jadi "aku suka makan tempe" selama 1 jam.',
  'Kirim foto selfie dengan ekspresi paling jelek.',
  'Sebut 3 hal yang kamu suka dari orang di kanan kamu.',
  'Ketik pesan "aku cuma mau bilang... aku suka kamu" ke kontak random.'
];

module.exports = {
  name: 'tod',
  description: 'Truth or Dare: pilih truth atau dare',
  usage: '.tod <truth|dare>',
  async execute(sock, msg, args) {
    const choice = (args[0] || '').toLowerCase();
    if (choice === 'truth' || choice === 't') {
      const q = TRUTHS[Math.floor(Math.random() * TRUTHS.length)];
      return sock.sendMessage(msg.key.remoteJid, { text: `🤔 Truth:\n${q}\nJawab jujur ya!` }, { quoted: msg });
    }
    if (choice === 'dare' || choice === 'd') {
      const d = DARES[Math.floor(Math.random() * DARES.length)];
      return sock.sendMessage(msg.key.remoteJid, { text: `😈 Dare:\n${d}\nLakuin sekarang!` }, { quoted: msg });
    }
    return sock.sendMessage(msg.key.remoteJid, { text: 'Pilih: *.tod truth* atau *.tod dare*' }, { quoted: msg });
  }
};
