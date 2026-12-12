const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config');
const { setup, checkout, transport, quote, output, png } = require('./support/rental-fixture');
const day = 86400000;
const slips = f => f.sent.filter(m => m.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣'));
async function checkoutToReview(f, t, kind = 'sewa') {
  const tx = transport(t);
  const { order, payment } = await checkout(f, kind);
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  const notice = f.sent.filter(m => m.image);
  assert.equal(notice.length, 1);
  assert.equal(notice[0].jid, f.owner);
  assert.deepEqual(notice[0].image, png);
  return order;
}
async function approve(f, order, value = 'TRX-E2E-001') {
  const begin = await f.send(`.acc ${order.id}`, { chat: f.owner });
  const prompt = output(begin, /referensi/, f.owner);
  assert.ok(prompt);
  return f.send(value, { chat: f.owner, quoted: quote(prompt) });
}

test('Task 6 Sewa: review grants one entitlement; exact slip is private and legacy renewal still stacks', async t => {
  const f = await setup(t);
  const o = await checkoutToReview(f, t);
  assert.equal((await f.read('sewa'))[f.group], undefined);
  await approve(f, o);
  const active = await f.store.getOrder(o.id);
  assert.equal(active.payment, 'verified');
  assert.equal(active.fulfillment, 'active');
  assert.equal(active.expiresAt, Date.now() + 7 * day);
  assert.equal((await f.read('sewa'))[f.group].expired, active.expiresAt);
  assert.equal(slips(f).length, 1);
  assert.equal(slips(f)[0].jid, f.member);
  assert.match(slips(f)[0].text, /𖥔\.\. ㅤStatus : AKTIF/);
  assert.match(slips(f)[0].text, new RegExp(o.id));
  await f.send(`.acc ${o.id}`, { chat: f.owner });
  await f.send(`.sewa lanjut ${o.id}`, { chat: f.other });
  await f.send(`.sewa lanjut ${o.id}`, { chat: f.member });
  assert.equal(slips(f).length, 1);
  assert.equal((await f.read('sewa'))[f.group].expired, active.expiresAt);
  await f.send(`.sewaadd ${f.group} 30`, { sender: f.owner });
  assert.equal((await f.read('sewa'))[f.group].expired, active.expiresAt + 30 * day);
  const status = await f.send('.sewa cek');
  assert.ok(status.some(m => m.jid === f.group && /Sisa waktu/.test(m.text)));
  assert.ok(f.sent.filter(m => m.jid === f.group).every(m => !m.image && !m.text?.includes(o.id)));
});

test('Task 6 Sewa: group change holds verified payment; recovery works while new checkout is OFF', async t => {
  const f = await setup(t);
  const o = await checkoutToReview(f, t);
  const original = f.sock.groupMetadata;
  let deny = true;
  t.mock.method(f.sock, 'groupMetadata', async jid => {
    const g = await original(jid);
    return deny ? { ...g, announce: true, participants: g.participants.map(p => p.id === f.bot ? { id: f.bot, admin: null } : p) } : g;
  });
  await approve(f, o);
  assert.equal((await f.store.getOrder(o.id)).payment, 'verified');
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'needs_retry');
  assert.equal((await f.read('sewa'))[f.group], undefined);
  assert.equal(slips(f).length, 0);
  config.rental.sewa = false;
  deny = false;
  const denied = await f.send(`.sewa lanjut ${o.id}`, { chat: f.other });
  assert.ok(denied.every(m => !m.text?.includes(o.id)));
  assert.equal((await f.read('sewa'))[f.group], undefined);
  await f.send(`.sewa lanjut ${o.id}`, { chat: f.member });
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'active');
  assert.equal(slips(f).length, 1);
  assert.equal(slips(f)[0].jid, f.member);
  assert.equal((await f.store.list()).length, 1);
  const disabled = await f.send('.sewa');
  assert.ok(disabled.some(m => /Cara sewa/.test(m.text || '')));
});

test('Task 6 Sewa: retry reports access lost instead of saying the group is active', async t => {
  const f = await setup(t);
  const order = await checkoutToReview(f, t);
  await approve(f, order);
  const active = await f.store.getOrder(order.id);
  assert.equal(active.fulfillment, 'active');
  const get = f.sock.groupMetadata;
  t.mock.method(f.sock, 'groupMetadata', async id => {
    const group = await get(id);
    return { ...group, participants: group.participants.filter(p => p.id !== f.bot) };
  });
  const out = await f.send(`.sewa lanjut ${order.id}`, { chat: f.member });
  assert.ok(output(out, /akses grup belum bisa diverifikasi/i, f.member));
  assert.equal((await f.read('sewa'))[f.group].expired, active.expiresAt);
  assert.equal(slips(f).length, 1);
});

test('Task 6 Sewa: late transfer evidence is retained for manual resolution, not activated', async t => {
  const f = await setup(t), tx = transport(t);
  const { order, payment } = await checkout(f);
  f.time(order.draftExpiresAt + 1);
  config.rental.sewa = false;
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  const latest = await f.store.getOrder(order.id);
  assert.equal(latest.latePayment, true);
  assert.equal(latest.payment, 'review');
  assert.deepEqual(await f.store.readProof(latest.proof), png);
  assert.equal(f.sent.filter(m => m.jid === f.owner && m.image).length, 1);
  const attempt = await f.send(`.acc ${order.id}`, { chat: f.owner });
  assert.match(attempt.map(m => m.text).join('\n'), /transfer terlambat.*manual/i);
  const check = await f.send(`.ordercek ${order.id}`, { chat: f.owner });
  assert.match(check.map(m => m.text).join('\n'), /review.*idle.*relayed/s);
  assert.ok(check.every(m => m.jid === f.owner));
  await f.send(`.ordercek ${order.id}`, { chat: f.other });
  assert.equal(f.sent.filter(m => m.jid === f.other && m.text?.includes(order.id)).length, 0);
  assert.equal((await f.read('sewa'))[f.group], undefined);
  assert.equal(slips(f).length, 0);
});

test('Task 6 Sewa: rejected order leaves no entitlement or active slip', async t => {
  const f = await setup(t);
  const o = await checkoutToReview(f, t);
  await f.send(`.tolak ${o.id}`, { chat: f.owner });
  await f.send(`.acc ${o.id}`, { chat: f.owner });
  await f.send(`.sewa lanjut ${o.id}`, { chat: f.member });
  assert.equal((await f.store.getOrder(o.id)).payment, 'rejected');
  assert.equal((await f.read('sewa'))[f.group], undefined);
  assert.equal(slips(f).length, 0);
});


test('Task 6 JadiBot: DM checkout to jailed worker; no active slip before enable, retry and flags stay scoped', async t => {
  const { bundle, message } = require('./support/jadibot-jail');
  const { createLauncher } = require('../src/lib/jadibot-sandbox');
  const { setTimeout: sleep } = require('node:timers/promises');
  const { root } = await bundle(t);
  const launch = createLauncher(root), workers = [];
  const launchTenant = Object.assign(async (context, fd) => {
    const child = await launch(context, fd);
    workers.push({ child, context });
    return child;
  }, { check: launch.check });
  const f = await setup(t, { launchTenant, now: Date.now() });
  const buyer = '12025550121@s.whatsapp.net';
  const tx = transport(t);
  const start = await f.send('.jadibot', { sender: buyer });
  assert.ok(output(start, /Lanjut di DM/, f.group));
  const menu = output(start, /Pilihan Paket/, buyer);
  assert.ok(menu);
  const selected = await f.send('01', { chat: buyer, quoted: quote(menu) });
  const instructions = output(selected, /𝗣𝗔𝗬𝗠𝗘𝗡𝗧/, buyer);
  assert.ok(instructions);
  const [order] = await f.store.list();
  assert.equal(order.price, 5000);
  assert.equal(order.days, 7);
  await f.send('', { chat: buyer, message: tx.media(png, 'image', { contextInfo: quote(instructions) }) });
  await f.send(`.konfirmasi ${order.id}`, { chat: buyer });
  assert.equal(workers.length, 0);
  assert.equal(f.sent.filter(m => m.image && m.jid === f.owner).length, 1);
  config.rental.jadibot = false; // Approved orders still run with new checkout closed.
  await approve(f, order, 'TEST-RUN-1501');
  assert.equal(workers.length, 1);
  const [{ child, context }] = workers;
  assert.equal(context.phoneJid, buyer);
  const wait = async fn => {
    const timeout = require('node:perf_hooks').performance.now() + 10000;
    for (let attempt = 0; attempt < 400; attempt++) {
      const result = await fn();
      if (result) return result;
      if (require('node:perf_hooks').performance.now() > timeout) break;
      await sleep(25);
    }
    assert.fail('Timed out waiting for isolated event');
  };
  await wait(() => output(f.sent, /TEST-PAIR/, buyer));
  assert.ok(f.sent.filter(m => /TEST-PAIR/.test(m.text || '')).every(m => m.jid === buyer));
  assert.equal(slips(f).length, 0);
  assert.equal((await f.store.getOrder(order.id)).activatedAt, undefined);
  // Pause the child's enable acknowledgment in the fake WA process. Storage
  // cannot report AKTIF just on readiness as long as serving isn't confirmed.
  child.send({ type: 'fixture-hold-enable', generation: context.generation });
  const serving = message(child, 'serving');
  child.send({ type: 'fixture-link', generation: context.generation, phoneJid: buyer, restart: true });
  await serving;
  await wait(async () => (await f.store.getOrder(order.id)).fulfillment === 'starting');
  assert.equal(slips(f).length, 0);
  assert.equal((await f.store.getOrder(order.id)).activatedAt, undefined);
  require('../src/lib/rental-jadibot').detach(f.sock);
  child.send({ type: 'fixture-release-enable', generation: context.generation });
  await wait(async () => (await f.store.getOrder(order.id)).fulfillment === 'active');
  assert.equal(slips(f).length, 0);
  assert.equal((await f.store.getOrder(order.id)).slip.status, 'queued');
  await f.event('connection.update', { connection: 'open' });
  await wait(() => slips(f).length);
  await f.event('connection.update', { connection: 'open' });
  const stored = await f.store.getOrder(order.id);
  assert.equal(stored.payment, 'verified');
  assert.equal(stored.fulfillment, 'active');
  assert.equal(stored.expiresAt - stored.activatedAt, 7 * day);
  assert.equal(slips(f)[0].jid, buyer);
  assert.equal(slips(f).length, 1);
  const canonical = (await require('node:fs/promises').readFile(require('node:path').join(__dirname, 'fixtures/moonveil-payment-slip.txt'), 'utf8')).trimEnd();
  const { wib } = require('../src/lib/rental-copy');
  assert.equal(slips(f)[0].text, canonical.replace('Fio', '-').replace('MV-JB-000000000001', order.id)
    .replace('12 Desember 2026 pukul 11.29.25 WIB', `${wib.format(stored.activatedAt)} WIB`));
  assert.equal((await f.read('sewa'))[f.group], undefined);
  await f.send(`.jadibot lanjut ${order.id}`, { chat: f.other });
  await f.send(`.jadibot cabut ${order.id}`, { chat: f.admin });
  await f.send(`.jadibot lanjut ${order.id}`, { chat: buyer });
  assert.equal(workers.length, 1);
  assert.equal((await f.store.getOrder(order.id)).expiresAt, stored.expiresAt);
  assert.ok(output(await f.send('.jadibot', { chat: buyer }), /JadiBot aktif/, buyer));
  assert.ok(output(await f.send('.jadibot', { chat: f.other }), /belum dibuka/, f.other));
  const exited = require('node:events').once(child, 'exit');
  await f.send(`.jadibot cabut ${order.id}`, { chat: f.owner });
  await exited;
  assert.equal((await f.store.getOrder(order.id)).fulfillment, 'revoked');
  assert.equal(slips(f).length, 1);
  assert.ok(output(await f.send('.ping'), /pong/i, f.group));
});

test('Task 6 checkout: a verified LID alias can resume a phone-JID order in its own DM', async t => {
  const f = await setup(t), tx = transport(t);
  const { order } = await checkout(f);
  const lid = '1500021@lid';
  const chat = { chat: lid, key: { senderPn: f.member, senderLid: lid } };
  const out = await f.send(`.sewa ${f.group}`, chat);
  const payment = output(out, /𝗣𝗔𝗬𝗠𝗘𝗡𝗧/, lid);
  assert.ok(payment, 'the trusted alias is a valid DM for this order');
  await f.send('', { ...chat, key: { senderPn: f.other, senderLid: lid },
    message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  assert.equal((await f.store.getOrder(order.id)).proof, undefined);
  await f.send('', { chat: lid, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  await f.send(`.konfirmasi ${order.id}`, chat);
  const saved = await f.store.getOrder(order.id);
  assert.equal(saved.payment, 'review');
  assert.equal(saved.buyerJid, f.member);
  assert.equal((await f.store.list()).length, 1);
  assert.equal(f.sent.filter(m => m.image && m.jid === f.owner).length, 1);
});

test('Task 6 checkout: a failed redisplay does not invalidate an already received Payment Details', async t => {
  const f = await setup(t), tx = transport(t);
  const { order, payment } = await checkout(f);
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (...args) => {
    if (args[0] === f.member && args[1].text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗗𝗘𝗧𝗔𝗜𝗟𝗦')) throw Error('fixture: no redisplay delivery');
    return send(...args);
  });
  await f.send(`.sewa ${f.group}`, { chat: f.member });
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  const saved = await f.store.getOrder(order.id);
  assert.equal(saved.payment, 'review');
  assert.deepEqual(await f.store.readProof(saved.proof), png);
  assert.equal(f.sent.filter(m => m.image && m.jid === f.owner).length, 1);
});

test('Task 6 checkout: a delivered Confirm button works if the relay result was ambiguous', async t => {
  const f = await setup(t), tx = transport(t);
  const relay = f.sock.relayMessage;
  t.mock.method(f.sock, 'relayMessage', async (...args) => {
    await relay(...args);
    const buttons = args[1].viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons;
    if (buttons.some(b => JSON.parse(b.buttonParamsJson).display_text === 'Konfirmasi Pembayaran')) {
      throw Error('fixture: confirm button may already have reached the buyer');
    }
  });
  const { order, payment, out } = await checkout(f);
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  const card = out.find(m => m.messageId);
  assert.ok(card);
  const [button] = card.message.viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons;
  const { id } = JSON.parse(button.buttonParamsJson);
  const tap = chat => f.send('', { chat, message: { interactiveResponseMessage: {
    nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: JSON.stringify({ id }) },
    contextInfo: { stanzaId: card.messageId }
  } } });
  await tap(f.other);
  assert.equal((await f.store.getOrder(order.id)).payment, 'waiting_proof');
  await tap(f.member);
  await tap(f.member);
  assert.equal((await f.store.getOrder(order.id)).payment, 'review');
  assert.equal(f.sent.filter(m => m.image && m.jid === f.owner).length, 1);
});

test('Task 6 checkout: proof still attaches after an ambiguous Payment Details relay', async t => {
  const f = await setup(t), tx = transport(t);
  const begin = await f.send(`.sewa ${f.group}`, { chat: f.member });
  const menu = output(begin, /Pilihan Paket/, f.member);
  assert.ok(menu);
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (jid, body, options) => {
    const result = await send(jid, body, options);
    if (body.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗗𝗘𝗧𝗔𝗜𝗟𝗦')) throw Error('transport returned no ack');
    return result;
  });
  await f.send('7', { chat: f.member, quoted: quote(menu) });
  const details = output(f.sent, /𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗗𝗘𝗧𝗔𝗜𝗟𝗦/, f.member);
  assert.ok(details);
  const [o] = await f.store.list();
  await f.send('', { chat: f.member, message: tx.media(png, 'document', { contextInfo: quote(details) }) });
  await f.send(`.konfirmasi ${o.id}`, { chat: f.member });
  const state = await f.store.getOrder(o.id);
  assert.equal(state.payment, 'review');
  assert.deepEqual(await f.store.readProof(state.proof), png);
  assert.equal(f.sent.filter(m => m.image && m.jid === f.owner).length, 1);
  assert.equal((await f.store.list()).length, 1);
});

test('Task 6 legacy: unknown native-flow replies reach existing triggers but raw data cannot dispatch a command', async t => {
  const f = await setup(t);
  await f.seed('autoresponder', { [f.group]: { 'fixture-legacy-reply': 'legacy trigger still works' } });
  const unknown = paramsJson => f.send('', { message: { interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'fixture-other', paramsJson } } } });
  const result = await unknown('{"id":"fixture-legacy-reply"}');
  assert.equal(result.filter(m => m.jid === f.group && m.text === 'legacy trigger still works').length, 1);
  assert.ok((await unknown('.ping')).every(m => !/pong/i.test(m.text || '')));
  assert.deepEqual(await f.store.list(), []);
});

test('Task 6 delivery: crash after relay before state commit holds; crash before claim recovers queued notice', async t => {
  const f = await setup(t), tx = transport(t);
  const first = await checkout(f);
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(first.payment) }) });
  const fs = require('node:fs/promises');
  const rename = fs.rename;
  let failPublish = false;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (failPublish && to.endsWith('/.rental/orders.json')) {
      failPublish = false;
      throw Object.assign(new Error('fixture ended after relay before finishSend'), { code: 'EIO' });
    }
    return rename(from, to);
  });
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (...params) => {
    const result = await send(...params);
    if (params[1].image && params[1].caption.includes(first.order.id)) failPublish = true;
    return result;
  });
  await f.send(`.konfirmasi ${first.order.id}`, { chat: f.member });
  assert.equal((await f.store.getOrder(first.order.id)).notice.status, 'sending');
  const second = await checkout(f, 'sewa', f.other, '120363000000000002@g.us');
  await f.send('', { chat: f.other, message: tx.media(png, 'image', { contextInfo: quote(second.payment) }) });
  await f.store.confirmOrder({ id: second.order.id, buyerJid: f.other });
  assert.equal((await f.store.getOrder(second.order.id)).notice.status, 'queued');
  for (let i = 0; i < 2; i++) await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.store.getOrder(first.order.id)).notice.status, 'uncertain');
  assert.equal((await f.store.getOrder(second.order.id)).notice.status, 'relayed');
  for (const { order } of [first, second]) {
    assert.equal(f.sent.filter(m => m.image && m.jid === f.owner && m.caption.includes(order.id)).length, 1);
  }
});

test('Task 6 delivery: approval committed before approver acknowledgement still grants one group term', async t => {
  const f = await setup(t);
  const order = await checkoutToReview(f, t);
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (...args) => {
    if (args[0] === f.owner && args[1].text?.includes('pembayaran terverifikasi')) throw new Error('fixture acknowledgement lost');
    return send(...args);
  });
  await approve(f, order);
  const state = await f.store.getOrder(order.id);
  assert.equal(state.fulfillment, 'active');
  await f.send(`.acc ${order.id}`, { chat: f.owner });
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.read('sewa'))[f.group].expired, state.expiresAt);
  assert.equal(slips(f).length, 1);
});

test('Task 6 delivery: ack beating relay completion remains recorded and does not resend', async t => {
  const { proto } = require('@whiskeysockets/baileys');
  const f = await setup(t), tx = transport(t);
  const { order, payment } = await checkout(f);
  await f.send('', { chat: f.member, message: tx.media(png, 'image', { contextInfo: quote(payment) }) });
  const send = f.sock.sendMessage;
  let imageCalls = 0;
  t.mock.method(f.sock, 'sendMessage', async (jid, body, options) => {
    const result = await send(jid, body, options);
    if (body.image) {
      imageCalls++;
      await f.event('messages.update', [{ key: result.key, update: { status: proto.WebMessageInfo.Status.DELIVERY_ACK } }]);
      throw Error('relay completion uncertain');
    }
    return result;
  });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  await f.event('connection.update', { connection: 'open' });
  await f.send(`.konfirmasi ${order.id}`, { chat: f.member });
  const state = (await f.store.getOrder(order.id)).notice;
  assert.equal(state.status, 'uncertain');
  assert.equal(state.deliveredAt, Date.now());
  assert.equal(imageCalls, 1);
});
