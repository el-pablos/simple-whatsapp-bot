const { parse, unit } = require('mathjs');
const axios = require('axios');

const currencies = new Set(Intl.supportedValuesOf('currency'));
const binary = new Set(['+', '-', '*', '/', '^', '%']);
const functions = new Set(['sqrt', 'abs', 'sin', 'cos', 'tan', 'log', 'log10', 'round', 'ceil', 'floor']);

// Evaluasi skalar saja; jangan jalankan bahasa ekspresi mathjs lengkap dari chat.
function scalar(input) {
  const tree = parse(input);
  tree.traverse((n, path, parent) => {
    if (n.isParenthesisNode || (n.isConstantNode && Number.isFinite(n.value))) return;
    if (n.isOperatorNode && binary.has(n.op) && !n.implicit) return;
    if (n.isFunctionNode && functions.has(n.name) && n.args.length === 1) return;
    if (n.isSymbolNode && (['pi', 'e'].includes(n.name) || (parent?.isFunctionNode && path === 'fn' && functions.has(n.name)))) return;
    throw new Error('Ekspresi tidak didukung');
  });
  const value = tree.evaluate();
  if (!Number.isFinite(value)) throw new Error('Hasil bukan bilangan hingga');
  return value;
}

module.exports = {
  name: 'hitung', description: 'Kalkulator, konversi satuan, dan kurs referensi',
  usage: '.hitung 2+2 | .hitung 100 km to mile | .hitung 100 USD ke IDR',
  async execute(sock, msg, args, onFailure) {
    const reply = text => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
    const input = args.join(' ').trim();
    if (!input) return reply('Contoh: .hitung sqrt(144), .hitung 100 km to mile, .hitung 100 USD ke IDR');
    if (input.length > 160) return reply('Ekspresi maksimal 160 karakter.');
    const conversion = /^(-?\d+(?:[.,]\d+)?)\s+([a-zA-Z]+)\s+(?:to|ke)\s+([a-zA-Z]+)$/i.exec(input);
    if (!conversion) {
      try { return reply(`🧮 ${input} = ${scalar(input)}`); }
      catch { return reply('Ga bisa ngitung: pakai angka, operasi aritmetika, atau fungsi seperti sqrt(144).'); }
    }
    const [, raw, from, to] = conversion;
    const amount = Number(raw.replace(',', '.'));
    const [src, dest] = [from.toUpperCase(), to.toUpperCase()];
    if (currencies.has(src) && currencies.has(dest)) {
      try {
        const { data } = await axios.get(`https://open.er-api.com/v6/latest/${src}`, { timeout: 8000, maxContentLength: 65536 });
        const rate = data?.rates?.[dest];
        if (data?.result !== 'success' || data.base_code !== src || !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(amount * rate)) return reply('Kurs pasangan ini belum tersedia.');
        return reply(`🧮 ${amount} ${src} = ${(amount * rate).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${dest} (kurs referensi ExchangeRate-API)`);
      } catch {
        onFailure?.();
        return reply('Gagal ambil kurs. Coba lagi nanti.');
      }
    }
    try {
      const value = unit(amount, from).toNumber(to);
      return reply(Number.isFinite(value) ? `🧮 ${value} ${to}` : 'Hasil di luar batas.');
    } catch { return reply('Satuan atau pasangan mata uang tidak dikenal.'); }
  }
};
