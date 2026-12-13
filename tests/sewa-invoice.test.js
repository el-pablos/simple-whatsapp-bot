const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const config = require('../config');
const sewa = require('../src/lib/sewa');
const fixture = require('./support/chat-fixture');
const { setup, checkout, transport, quote, output, png } = require('./support/rental-fixture');

const day = 86400000;
const target = '120363000000000071@g.us';
const otherTarget = '120363000000000072@g.us';
const invoices = messages => messages.filter(m => m.text?.startsWith('Invoice Aktivasi Sewa\n'));
const banners = messages => messages.filter(m => m.text?.includes('*Sewa Aktif*'));
const isInvoice = body => invoices([body]).length === 1;
const recipients = row => Object.fromEntries(Object.entries(row.recipients).map(([jid, entry]) => [jid, entry.status]));
const records = row => Object.values(row.activationInvoices || {});
function setBilling(t, owner, ...admins) {
  const previous = { sewaBillingOwnerJid: config.sewaBillingOwnerJid, sewaInvoiceAdmins: config.sewaInvoiceAdmins };
  Object.assign(config, { sewaBillingOwnerJid: owner, sewaInvoiceAdmins: admins });
  t.after(() => Object.assign(config, previous));
}
const add = (f, id, group = target, pkg = '7') => f.send(`.sewaadd ${group} ${pkg}`, { sender: f.owner, id });

function targetMetadata(f) {
  return { id: target, subject: 'Grup Target\n*Uji*', announce: false, participants: [
    { id: f.bot, admin: 'admin' },
    { id: '8001@lid', phoneNumber: f.owner, admin: 'superadmin' },
    { id: '8002@lid', phoneNumber: f.admin, admin: 'admin' },
    { id: f.member, admin: null }, { id: f.other, admin: 'admin' }
  ] };
}

test('cross-chat activation sends the legacy banner only to the target and invoices only to billing and approved admins', async t => {
  const f = await fixture(t);
  const billing = '106@s.whatsapp.net';
  config.ownerNumber = '107';
  config.ownerJids.push(f.other);
  f.sock.user.lid = '8000:2@lid';
  setBilling(t, billing, `${target}=8003@lid`, `${target}=8002@lid`, `${target}=${f.member}`,
    `${f.group}=${f.other}`, `${target}=${f.bot}`, `${target}=8000@lid`);
  const queries = [], beforeSend = [];
  t.mock.method(f.sock, 'groupMetadata', async jid => {
    queries.push(jid);
    const meta = targetMetadata(f);
    meta.participants[0].lid = '8000@lid';
    meta.participants.push({ id: '8003@lid', phoneNumber: billing, admin: 'superadmin' });
    return meta;
  });
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (jid, body, options) => {
    if (isInvoice(body) || banners([body]).length) beforeSend.push({ jid, state: await f.read('sewa') });
    return send.call(f.sock, jid, body, options);
  });
  const event = f.envelope(`.sewaadd ${target} 7`, { sender: f.owner, id: 'target-command', mentions: [f.group] });
  const out = await f.batch(event);
  const delivered = invoices(out);
  assert.deepEqual(queries, [target]);
  assert.deepEqual(delivered.map(m => m.jid).sort(), [billing, f.admin].sort());
  const golden = await fs.readFile(path.join(__dirname, 'fixtures/sewa-active-banner.txt'), 'utf8');
  assert.deepEqual(banners(out), [{ jid: target, text: golden, options: undefined }]);
  assert.deepEqual(out.filter(m => m.jid === target), banners(out));
  assert.deepEqual(out.filter(m => m.jid === f.group).map(m => m.text), ['✅ Sewa aktif: paket 7 hari.']);
  assert.equal(out.length, 4);
  assert.deepEqual(beforeSend.map(m => m.jid).sort(), [target, billing, f.admin].sort());
  for (const { jid, state } of beforeSend) {
    assert.deepEqual(Object.keys(state), [target]);
    assert.equal(state[target].expired, Date.now() + 7 * day);
    assert.equal(records(state[target]).length, 1);
    if (jid !== target) assert.equal(records(state[target])[0].recipients[jid].status, 'uncertain');
  }
  for (const m of delivered) assert.equal(m.options?.quoted, undefined);
  for (const m of delivered) {
    assert.match(m.text, /^Invoice Aktivasi Sewa\nRef: MV-ACT-[A-F0-9]{32}\nGrup: Grup Target Uji\nPaket: 7 hari\nAktif: 19 Juni 2025 pukul 08\.00\.00 WIB\nBerakhir: 26 Juni 2025 pukul 08\.00\.00 WIB\nStatus: AKTIF — Aktivasi manual$/);
    assert.equal(m.image, undefined);
    assert.equal(m.linkPreview, null);
    assert.doesNotMatch(m.text, /rekening|transfer|buyer|terverifikasi|Rp/i);
  }
  const state = await f.read('sewa');
  const [row] = records(state[target]);
  assert.deepEqual(recipients(row), { [billing]: 'relayed', [f.admin]: 'relayed', [f.member]: 'held' });
  assert.deepEqual((await f.batch(event)).map(m => [m.jid, m.text]),
    [[f.group, 'Perintah ini sudah diproses. Durasi tidak ditambah lagi.']]);
  await f.event('connection.update', { connection: 'open' });
  assert.equal(banners(f.sent).length, 1);
  assert.equal(invoices(f.sent).length, 2);
  assert.deepEqual(await f.read('sewa'), state);
});

test('an empty, invalid or self billing destination never falls back to the command owners or bot', async t => {
  const f = await fixture(t);
  f.sock.user.lid = '8000:2@lid';
  setBilling(t, '', `${target}=${f.admin}`, `${target}=${f.bot}`, `${target}=8000@lid`);
  t.mock.method(f.sock, 'groupMetadata', async () => {
    const meta = targetMetadata(f);
    meta.participants[0].lid = '8000@lid';
    return meta;
  });
  for (const jid of ['', target, f.bot, '8000@lid']) {
    config.sewaBillingOwnerJid = jid;
    assert.deepEqual(invoices(await add(f, `billing-${jid}`)).map(m => m.jid), [f.admin]);
    const latest = records((await f.read('sewa'))[target]).at(-1);
    assert.deepEqual(recipients(latest), { [f.admin]: 'relayed' });
  }
});

test('a unique authenticated bot LID is enough for membership, but not an unbound or conflicting identity', async t => {
  const f = await fixture(t);
  const lid = '8090@lid';
  f.sock.user.lid = '8090:2@lid';
  setBilling(t, f.owner, `${target}=8002@lid`, `${target}=8888@lid`);
  let mode = 'valid';
  t.mock.method(f.sock, 'groupMetadata', async () => {
    const meta = targetMetadata(f);
    meta.participants[0] = { id: mode === 'unbound' ? '8099@lid' : lid, admin: 'admin' };
    meta.participants.push({ id: '8888@lid', admin: 'admin' });
    if (mode === 'conflict') meta.participants[0].phoneNumber = '777@s.whatsapp.net';
    if (mode === 'duplicate') meta.participants.push({ id: lid, admin: null });
    return meta;
  });
  const sent = invoices(await add(f, 'auth-lid'));
  assert.deepEqual(sent.map(x => x.jid).sort(), [f.owner, f.admin].sort());
  const [invoice] = records((await f.read('sewa'))[target]);
  assert.deepEqual(recipients(invoice), { [f.owner]: 'relayed', [f.admin]: 'relayed', '8888@lid': 'held' });
  for (mode of ['unbound', 'conflict', 'duplicate']) {
    assert.equal(invoices(await add(f, mode)).length, 0, mode);
    const latest = records((await f.read('sewa'))[target]).at(-1);
    assert.deepEqual(recipients(latest), { [f.owner]: 'held', '8002@lid': 'held', '8888@lid': 'held' }, mode);
  }
});

test('missing, wrong-target or conflicting metadata holds unverified recipients; roles are fetched again on renewal', async t => {
  const f = await fixture(t);
  setBilling(t, f.owner, `${target}=8002@lid`, `${target}=8888@lid`);
  let mode = 'missing';
  const queries = [];
  t.mock.method(f.sock, 'groupMetadata', async jid => {
    queries.push(jid);
    if (mode === 'missing') throw Error('fixture metadata unavailable');
    const m = targetMetadata(f);
    if (mode === 'wrong') return { ...m, id: f.group };
    m.participants.push({ id: '8888@lid', admin: 'admin' });
    if (mode === 'conflict') m.participants.push({ id: '8002@lid', phoneNumber: f.other, admin: 'admin' });
    if (mode === 'demoted') m.participants.find(p => p.id === '8002@lid').admin = null;
    return m;
  });
  for (const unclear of ['missing', 'wrong']) {
    mode = unclear;
    assert.equal(invoices(await add(f, unclear)).length, 0);
    const invoice = records((await f.read('sewa'))[target]).at(-1);
    assert.deepEqual(recipients(invoice), { [f.owner]: 'held', '8002@lid': 'held', '8888@lid': 'held' });
  }
  mode = 'conflict';
  assert.deepEqual(invoices(await add(f, 'conflict')).map(m => m.jid), [f.owner]);
  mode = 'valid';
  assert.deepEqual(invoices(await add(f, 'valid')).map(m => m.jid).sort(), [f.owner, f.admin].sort());
  mode = 'demoted';
  assert.deepEqual(invoices(await add(f, 'demoted')).map(m => m.jid), [f.owner]);
  const last = records((await f.read('sewa'))[target]).at(-1);
  assert.deepEqual(recipients(last), { [f.owner]: 'relayed', [f.admin]: 'held', '8888@lid': 'held' });
  assert.deepEqual(queries, [target, target, target, target, target]);
});

test('manual replay cannot renew twice, change target, or resend, even after an expired row is removed', async t => {
  const f = await fixture(t);
  setBilling(t, f.owner);
  t.mock.method(f.sock, 'groupMetadata', async () => targetMetadata(f));
  const original = f.envelope(`.sewaadd ${target} 7`, { sender: f.owner, id: 'same-command' });
  await f.batch(original, original);
  const inserted = (await f.read('sewa'))[target];
  assert.equal(inserted.expired, Date.now() + 7 * day);
  assert.equal(invoices(f.sent).length, 1);
  assert.deepEqual(banners(f.sent).map(m => m.jid), [target]);
  const movedReplay = await add(f, 'same-command', otherTarget, '30');
  assert.equal(invoices(movedReplay).length, 0);
  assert.equal(banners(movedReplay).length, 0);
  assert.equal((await f.read('sewa'))[otherTarget], undefined);
  const renewal = await add(f, 'new-command', target, '30');
  const [renewed] = invoices(renewal);
  assert.ok(renewed);
  assert.deepEqual(banners(renewal).map(m => m.jid), [target]);
  assert.match(banners(renewal)[0].text, /📦 Paket — 30 hari\n.*⏳ Berakhir — 37 hari lagi/);
  assert.notEqual(renewed.text.split('\n')[1], invoices(f.sent)[0].text.split('\n')[1]);
  const before = (await f.read('sewa'))[target];
  assert.equal(before.expired, inserted.expired + 30 * day);
  f.time(before.expired + 1);
  assert.equal(await sewa.cleanupExpired(target, async () => true), true);
  assert.equal((await f.read('sewa'))[target], undefined);
  const archivedReplay = await add(f, 'same-command');
  assert.equal(invoices(archivedReplay).length, 0);
  assert.equal(banners(archivedReplay).length, 0);
  assert.equal((await f.read('sewa'))[target], undefined);
  const archived = path.join(f.dir, '.rental', 'sewa-invoice-history.json');
  assert.equal((await fs.stat(archived)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await fs.readFile(archived, 'utf8')), before.activationInvoices);
});

test('ambiguous banner and invoice sends do not undo activation or replay either message', async t => {
  const f = await fixture(t);
  setBilling(t, f.owner, `${target}=${f.admin}`);
  t.mock.method(f.sock, 'groupMetadata', async () => targetMetadata(f));
  const orig = f.sock.sendMessage;
  const attempts = [];
  t.mock.method(f.sock, 'sendMessage', async (jid, body, options) => {
    const delivered = await orig.call(f.sock, jid, body, options);
    if (banners([body]).length) throw Error('fixture: group banner result ambiguous');
    if (!isInvoice(body)) return delivered;
    attempts.push(jid);
    if (jid === f.admin) throw Error('fixture: failed after sending');
    return { ...delivered, key: { ...delivered.key, id: 'unrelated-server-return' } };
  });
  const result = await add(f, 'ambiguous');
  assert.ok(result.some(m => m.jid === f.group && /Sewa aktif:/.test(m.text || '')));
  const row = (await f.read('sewa'))[target];
  assert.equal(row.expired, Date.now() + 7 * day);
  assert.deepEqual(recipients(records(row)[0]), { [f.owner]: 'uncertain', [f.admin]: 'uncertain' });
  await f.event('connection.update', { connection: 'open' });
  await add(f, 'ambiguous');
  assert.deepEqual(attempts.sort(), [f.owner, f.admin].sort());
  assert.deepEqual(banners(f.sent).map(m => m.jid), [target]);
  assert.deepEqual((await f.read('sewa'))[target], row);
});

test('boot retries only an unclaimed invoice, using current target roles and without another renewal', async t => {
  const f = await fixture(t);
  setBilling(t, f.owner, `${target}=${f.admin}`);
  let admin = true;
  t.mock.method(f.sock, 'groupMetadata', async jid => {
    assert.equal(jid, target);
    const meta = targetMetadata(f);
    meta.participants.find(p => p.phoneNumber === f.admin).admin = admin ? 'admin' : null;
    return meta;
  });
  let failClaim = true, writes = 0;
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (to === path.join(f.dir, 'sewa.json') && ++writes === 2 && failClaim) {
      throw Object.assign(Error('fixture could not commit invoice claim'), { code: 'EIO' });
    }
    return rename(from, to);
  });
  assert.equal(invoices(await add(f, 'recoverable')).length, 0);
  const pending = (await f.read('sewa'))[target];
  assert.equal(pending.expired, Date.now() + 7 * day);
  assert.equal(records(pending)[0].recipients, null);
  failClaim = false;
  admin = false;
  await f.event('connection.update', { connection: 'open' });
  await f.event('connection.update', { connection: 'open' });
  assert.deepEqual(invoices(f.sent).map(m => m.jid), [f.owner]);
  const current = (await f.read('sewa'))[target];
  assert.equal(current.expired, pending.expired);
  assert.deepEqual(recipients(records(current)[0]), { [f.owner]: 'relayed', [f.admin]: 'held' });
});

test('invalid event key, unauthorized manual command or failed durable publish cannot send an invoice', async t => {
  const f = await fixture(t);
  t.mock.method(f.sock, 'groupMetadata', async () => targetMetadata(f));
  await f.send(`.sewaadd ${target} 7`, { sender: f.member });
  await add(f, '');
  await f.send(`.sewaadd ${target} ${otherTarget} 7`, { sender: f.owner });
  assert.deepEqual(await f.read('sewa'), {});
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (to === path.join(f.dir, 'sewa.json')) throw Object.assign(Error('fixture disk failure'), { code: 'EIO' });
    return rename(from, to);
  });
  await add(f, 'not-committed');
  assert.deepEqual(await f.read('sewa'), {});
  assert.equal(invoices(f.sent).length, 0);
  assert.ok(f.sent.every(m => !/Sewa aktif:/.test(m.text || '')));
  assert.equal(banners(f.sent).length, 0);
});

test('checkout invoice follows durable activation and shares neither buyer slip nor payment details with admins', async t => {
  const f = await setup(t);
  const billing = '106@s.whatsapp.net';
  setBilling(t, billing, `${target}=${f.admin}`, `${f.group}=${f.other}`);
  const origMeta = f.sock.groupMetadata;
  t.mock.method(f.sock, 'groupMetadata', async jid => jid === target ? targetMetadata(f) : origMeta.call(f.sock, jid));
  const { order, payment } = await checkout(f, 'sewa', f.member, target);
  assert.equal(invoices(f.sent).length, 0);
  const tx = transport(t);
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  const begin = await f.send(`.acc ${order.id}`, { chat: f.owner });
  const prompt = output(begin, /referensi/, f.owner);
  assert.ok(prompt);
  assert.equal(invoices(f.sent).length, 0);
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (jid, body, opts) => {
    if (isInvoice(body)) {
      const row = await f.store.getOrder(order.id);
      assert.equal(row.fulfillment, 'active');
      assert.equal(row.payment, 'verified');
      assert.equal((await f.read('sewa'))[target].expired, row.expiresAt);
    }
    return send.call(f.sock, jid, body, opts);
  });
  await f.send('REF-PRIVATE-0001', { chat: f.owner, quoted: quote(prompt) });
  await f.send('REF-PRIVATE-0001', { chat: f.owner, quoted: quote(prompt) });
  await f.send(`.sewa lanjut ${order.id}`, { chat: f.member });
  const sent = invoices(f.sent);
  assert.deepEqual(sent.map(x => x.jid).sort(), [billing, f.admin].sort());
  assert.equal(banners(f.sent).length, 0);
  for (const m of sent) {
    assert.match(m.text, /Status: AKTIF$/);
    assert.doesNotMatch(m.text, new RegExp(`REF-PRIVATE|${order.id}|${f.member}|12025550114|rekening|transfer|Nama Fixture|buyer`, 'i'));
    assert.equal(m.image, undefined);
  }
  const slip = f.sent.filter(x => x.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣'));
  assert.equal(slip.length, 1);
  assert.equal(slip[0].jid, f.member);
  const golden = (await fs.readFile(path.join(__dirname, 'fixtures/moonveil-payment-slip.txt'), 'utf8')).trimEnd();
  assert.equal(slip[0].text, golden.replace('Fio', '-').replace('MV-JB-000000000001', order.id)
    .replace('JadiBot · 1 minggu', 'Sewa Bot · 7 hari').replace('12 Desember 2026 pukul 11.29.25 WIB', '19 Juni 2025 pukul 08.00.00 WIB'));
  assert.equal((await f.read('sewa'))[target].expired, Date.now() + 7 * day);
  assert.deepEqual(recipients(records((await f.read('sewa'))[target])[0]), { [billing]: 'relayed', [f.admin]: 'relayed' });
});
