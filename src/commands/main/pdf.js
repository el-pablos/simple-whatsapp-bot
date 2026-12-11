const { addAbortSignal } = require('node:stream');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { unwrapMessage, getQuotedMessage } = require('../../lib/message');
const { runPdf, MAX_BYTES, MAX_PAGES, sizeLimit, invalid } = require('../../lib/pdf-job');

const usage = 'Kirim perintah sebagai caption dokumen atau reply file PDF. Batas 8 MiB per dokumen, total 200 halaman.\nSubcommand:\n.pdf info — info PDF\n.pdf extract 2 atau .pdf extract 1-3 — ambil halaman\n.pdf merge — reply PDF pertama dengan PDF kedua, tulis .pdf merge di caption.';
const needsPdf = 'Reply file PDF atau kirim dokumen PDF dengan perintah di caption.';
const rangeError = `Rentang tidak valid. Pakai nomor atau rentang halaman 1–${MAX_PAGES}, misalnya .pdf extract 2-4.`;
const signature = Buffer.from('%PDF-');
class InputError extends Error {}

function validate(doc) {
  const mime = doc.mimetype?.toLowerCase();
  const generic = !mime || mime === 'application/octet-stream';
  if (mime !== 'application/pdf' && !(generic && /\.pdf$/i.test(doc.fileName))) throw new InputError(needsPdf);
  if (doc.fileLength != null) {
    const length = Number(doc.fileLength);
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_BYTES) throw new InputError(sizeLimit);
  }
  // Baileys falls back to concatenating directPath onto its CDN hostname.
  if (!doc.url?.startsWith('https://mmg.whatsapp.net/') && !doc.directPath?.startsWith('/')) throw new InputError(needsPdf);
}

async function download(doc) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const stream = await downloadContentFromMessage(doc, 'document', { options: { signal: controller.signal, maxRedirects: 0 } });
    let length = 0;
    const chunks = [];
    for await (const chunk of addAbortSignal(controller.signal, stream)) {
      length += chunk.length;
      if (length > MAX_BYTES) throw new InputError(sizeLimit);
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, length);
    if (!bytes.subarray(0, signature.length).equals(signature)) throw new InputError(invalid);
    return bytes;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

module.exports = {
  name: 'pdf',
  description: 'Lihat info, ambil halaman, atau gabungkan dua PDF',
  usage,
  async execute(sock, msg, args, onFailure) {
    const reply = text => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
    const sub = args[0]?.toLowerCase();
    if (!['info', 'extract', 'merge'].includes(sub)) return reply(usage);
    let range;
    if (sub === 'extract') {
      const m = /^([1-9]\d*)(?:-([1-9]\d*))?$/.exec(args[1] ?? '1');
      if (!m || args.length > 2) return reply(rangeError);
      range = [Number(m[1]), Number(m[2] ?? m[1])];
      if (range[1] < range[0] || range[1] > MAX_PAGES) return reply(rangeError);
    } else if (args.length !== 1) return reply(usage);

    const own = unwrapMessage(msg.message)?.documentMessage;
    const quoted = getQuotedMessage(msg)?.message?.documentMessage;
    const docs = sub === 'merge' ? [quoted, own] : [own || quoted];
    if (docs.some(doc => !doc)) return reply(sub === 'merge' ? 'Perlu dua PDF. Reply PDF pertama dengan PDF kedua, tulis .pdf merge di caption.' : needsPdf);

    let result;
    try {
      docs.forEach(validate);
      const buffers = [];
      for (const doc of docs) buffers.push(await download(doc));
      result = await runPdf({ sub, buffers, range });
    } catch (err) {
      if (!(err instanceof InputError)) onFailure?.();
      return reply(err instanceof InputError ? err.message : 'Gagal mengunduh atau memproses PDF. Coba PDF yang lebih kecil atau kirim ulang.');
    }
    if (result.text) return reply(result.text);
    return sock.sendMessage(msg.key.remoteJid, { document: Buffer.from(result.bytes), fileName: result.fileName, mimetype: 'application/pdf' }, { quoted: msg });
  }
};
