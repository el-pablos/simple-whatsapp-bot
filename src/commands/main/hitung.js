const { evaluate, unit } = require('mathjs');
const axios = require('axios');
const EXCHANGE_API = 'https://open.er-api.com/v6/latest';

module.exports = {
  name: 'hitung',
  description: 'Kalkulator matematika, konversi satuan, dan mata uang',
  usage: '.hitung <ekspresi> | .hitung 100 km to mile | .hitung 100 usd to idr',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const input = args.join(' ').trim();
    if (!input) {
      return sock.sendMessage(jid, { text: 'Contoh:\n.hitung 2+2\n.hitung sqrt(144)\n.hitung 100 km to mile\n.hitung 100 usd to idr' }, { quoted: msg });
    }
    // Currency: 100 usd to idr
    const curr = input.match(/^([\d.,]+)\s+([A-Za-z]{3})\s+(?:to|ke)\s+([A-Za-z]{3})$/i);
    if (curr) {
      try {
        const amount = parseFloat(curr[1].replace(/,/g, ''));
        const from = curr[2].toUpperCase(), to = curr[3].toUpperCase();
        const res = await axios.get(`${EXCHANGE_API}/${from}`, { timeout: 10000 });
        const rate = res.data?.rates?.[to];
        if (!rate) return sock.sendMessage(jid, { text: `Mata uang ${to} ga dikenal` }, { quoted: msg });
        const result = (amount * rate).toLocaleString(undefined, { maximumFractionDigits: 2 });
        await sock.sendMessage(jid, { text: `🧮 ${amount.toLocaleString()} ${from} = ${result} ${to}` }, { quoted: msg });
      } catch (e) {
        await sock.sendMessage(jid, { text: `Gagal ambil kurs: ${e.message}` }, { quoted: msg });
      }
      return;
    }
    // Unit: 100 km to mile
    const uni = input.match(/^([\d.]+)\s+(\w+)\s+(?:to|ke)\s+(\w+)$/i);
    if (uni) {
      try {
        const result = unit(parseFloat(uni[1]), uni[2]).to(uni[3]);
        await sock.sendMessage(jid, { text: `🧮 ${result.toString()}` }, { quoted: msg });
      } catch (e) {
        await sock.sendMessage(jid, { text: `Ga bisa konversi: ${e.message}` }, { quoted: msg });
      }
      return;
    }
    // Math expression
    try {
      const result = evaluate(input);
      await sock.sendMessage(jid, { text: `🧮 ${input} = ${typeof result === 'object' ? result.toString() : result}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `Ga bisa ngitung: ${e.message}` }, { quoted: msg });
    }
  }
};
