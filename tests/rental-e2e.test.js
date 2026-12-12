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
