const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');


const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PAGES = 200;
const invalid = 'PDF tidak valid, rusak, atau terenkripsi.';
const pageLimit = `Batas PDF: ${MAX_PAGES} halaman total.`;
const sizeLimit = 'Batas PDF: 8 MiB per dokumen.';

async function processPdf({ sub, buffers, range }) {
  const { PDFDocument } = require('pdf-lib');
  const output = sub === 'info' ? null : await PDFDocument.create();
  let total = 0;
  for (const bytes of buffers) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    const count = doc.getPageCount();
    total += count;
    if (count === 0) return { text: invalid };
    if (total > MAX_PAGES) return { text: pageLimit };
    if (!output) {
      const field = (value, fallback) => value?.slice(0, 200).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() || fallback;
      const title = field(doc.getTitle(), 'Tidak ada judul');
      const author = field(doc.getAuthor(), 'Tidak diketahui');
      const date = doc.getCreationDate()?.toLocaleDateString('id-ID') || 'Tidak diketahui';
      return { text: `📄 *PDF Info*\n\nHalaman: ${count}\nJudul: ${title}\nPenulis: ${author}\nDibuat: ${date}` };
    }
    const [start, end] = range || [1, count];
    if (end > count) return { text: `Rentang tidak valid. PDF punya ${count} halaman.` };
    const pages = await output.copyPages(doc, Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i));
    for (const page of pages) output.addPage(page);
  }
  const bytes = await output.save();
  if (bytes.length > MAX_BYTES) return { text: sizeLimit };
  return { bytes, fileName: range ? `extract_${range.join('-')}.pdf` : 'merge.pdf' };
}

// Parsing and inflation of untrusted PDFs must not block the bot event loop.
function runPdf(job) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: job, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 64 } });
    worker.stdout.resume();
    worker.stderr.resume();
    const timer = setTimeout(() => worker.terminate(), 8000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => { clearTimeout(timer); reject(new Error('PDF worker stopped')); });
  });
}
if (!isMainThread && require.main === module) {
  processPdf(workerData).then(result => parentPort.postMessage(result, result.bytes ? [result.bytes.buffer] : []))
    .catch(() => parentPort.postMessage({ text: invalid }));
}
module.exports = { runPdf, MAX_BYTES, MAX_PAGES, sizeLimit, invalid };
