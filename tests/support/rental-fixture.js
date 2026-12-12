const config = require('../../config');
const fixture = require('./chat-fixture');
const { createOrders } = require('../../src/lib/rental-orders');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { createCipheriv, createHash, createHmac, hkdfSync } = require('node:crypto');
const https = require('node:https');
const { EventEmitter } = require('node:events');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYp0AAAAASUVORK5CYII=', 'base64');
const syntheticAccount = { id: 'gopay', label: 'GoPay', number: '12025550114', holder: 'Nama Fixture' };
const quote = m => ({ stanzaId: m.options?.messageId || m.fixtureId });
const output = (messages, pattern, jid) => messages.find(m => m.jid === jid && pattern.test(m.text || ''));

async function setup(t, opts = {}) {
  const f = await fixture(t, opts);
  const previous = config.rental;
  config.rental = { sewa: true, jadibot: true, approverJid: f.owner, capacity: 2, accounts: [syntheticAccount] };
  t.after(() => { config.rental = previous; });
  const send = f.sock.sendMessage;
  f.sock.sendMessage = async (...args) => {
    const result = await send(...args);
    f.sent.at(-1).fixtureId = result.key.id;
    return result;
  };
  f.sock.relayMessage = async (jid, message, { messageId }) => { f.sent.push({ jid, message, messageId }); };
  return { ...f, store: createOrders({ dir: path.join(f.dir, '.rental'), approverJid: f.owner }), media: null };
}
async function checkout(f, kind = 'sewa', who = f.member, group = f.group) {
  const [pkg, command] = kind === 'sewa' ? ['7', `.sewa ${group}`] : ['01', '.jadibot'];
  const begin = await f.send(command, { chat: who });
  const menu = output(begin, /Pilihan Paket/, who);
  assert.ok(menu, 'harus tampil menu paket di DM');
  const out = await f.send(pkg, { chat: who, quoted: quote(menu) });
  const payment = output(out, /𝗣𝗔𝗬𝗠𝗘𝗡𝗧/, who);
  assert.ok(payment, 'payment detail perlu tampil di DM');
  const order = (await f.store.list()).find(o => o.buyerJid === who && o.kind === kind && o.payment === 'waiting_proof');
  assert.ok(order);
  return { order, payment, out };
}

// The CDNs are fake; AES payload, HMAC, application downloader and decoder are real.
function transport(t) {
  const payloads = new Map(), calls = [];
  t.mock.method(https, 'get', (url, options, respond) => {
    assert.equal(url.hostname, 'mmg.whatsapp.net');
    assert.ok(options.signal instanceof AbortSignal);
    const result = payloads.get(url.pathname);
    assert.ok(result, 'unexpected CDN path');
    const req = new EventEmitter();
    const io = new PassThrough();
    io.statusCode = result.status || 200;
    options.signal.addEventListener('abort', () => { result.aborted = true; io.destroy(); }, { once: true });
    calls.push(result);
    queueMicrotask(() => { respond(io); if (!result.hang) io.end(result.bytes); });
    return req;
  });
  return { calls, media(bytes = png, type = 'image', ext = {}, wire = {}) {
    const urlPath = `/v/t62.7118-24/fixture-${payloads.size}.enc`;
    const mediaKey = Buffer.alloc(32, 17);
    const keys = Buffer.from(hkdfSync('sha256', mediaKey, Buffer.alloc(0), `WhatsApp ${type === 'image' ? 'Image' : 'Document'} Keys`, 112));
    const iv = keys.subarray(0, 16);
    const cipher = createCipheriv('aes-256-cbc', keys.subarray(16, 48), iv);
    const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const mac = createHmac('sha256', keys.subarray(48, 80)).update(iv).update(ciphertext).digest().subarray(0, 10);
    const encrypted = Buffer.concat([ciphertext, mac]);
    const digest = data => createHash('sha256').update(data).digest();
    payloads.set(urlPath, { bytes: encrypted, ...wire });
    return { [`${type}Message`]: { mimetype: 'image/png', mediaKey, directPath: urlPath, fileLength: bytes.length,
      fileSha256: digest(bytes), fileEncSha256: digest(encrypted), ...ext } };
  } };
}
module.exports = { setup, checkout, quote, output, transport, png };
