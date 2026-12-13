const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { proto } = require('@whiskeysockets/baileys');
const fixture = require('./support/chat-fixture');
const config = require('../config');
const { setup, output, quote } = require('./support/rental-fixture');

// P1 #1: LID-only buyer must not enter checkout, create order, or see transfer instructions.
test('LID-only buyer cannot enter JadiBot checkout, create order, or receive transfer instructions', async t => {
  const launchTenant = Object.assign(() => assert.fail('should not launch'), { check: async () => {} });
  const f = await setup(t, { launchTenant });
  const lid = '170001@lid';
  const out = await f.send('.jadibot', { chat: lid, key: { senderLid: lid } });
  assert.ok(out.length > 0, 'should get a reply');
  assert.ok(out.every(m => !/Pilihan Paket|𝗣𝗔𝗬𝗠𝗘𝗡𝗧|Transfer|GoPay|BCA|rekening/.test(m.text || '')));
  assert.match(out[0].text, /nomor telepon|belum bisa diverifikasi/i);
  assert.deepEqual(await f.store.list(), []);
});

test('PN buyer proceeds normally through JadiBot checkout', async t => {
  const launchTenant = Object.assign(() => assert.fail('should not launch'), { check: async () => {} });
  const f = await setup(t, { launchTenant });
  const out = await f.send('.jadibot', { chat: f.member });
  const menu = output(out, /Pilihan Paket/, f.member);
  assert.ok(menu, 'PN buyer should see package menu');
  const selected = await f.send('01', { chat: f.member, quoted: quote(menu) });
  assert.ok(output(selected, /𝗣𝗔𝗬𝗠𝗘𝗡𝗧/, f.member), 'PN buyer should see payment details');
  const [order] = await f.store.list();
  assert.equal(order.kind, 'jadibot');
  assert.equal(order.buyerJid, f.member);
});

// P1 #2: canSell must reject non-executable bin/node.
test('canSell rejects bundle with non-executable bin/node', async t => {
  if (process.getuid() !== 0) return; // Can't test ownership as non-root
  const { createLauncher } = require('../src/lib/jadibot-sandbox');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'jadibot-bundle-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  for (const dir of ['', 'app', 'app/src', 'app/node_modules', 'bin', 'state']) {
    await fs.mkdir(path.join(tmp, dir), { recursive: true });
    await fs.chown(path.join(tmp, dir), 0, 0);
  }
  for (const file of ['app/index.js', 'app/config.js', 'app/src/jadibot-worker.js']) {
    await fs.writeFile(path.join(tmp, file), '');
    await fs.chown(path.join(tmp, file), 0, 0);
  }
  await fs.writeFile(path.join(tmp, 'bin/node'), '');
  await fs.chown(path.join(tmp, 'bin/node'), 0, 0);
  for (let p = path.dirname(tmp); p !== '/'; p = path.dirname(p)) {
    try { await fs.chown(p, 0, 0); } catch {}
  }
  const launch = createLauncher(tmp);
  await assert.rejects(launch.check(), /executable|izin|permission/i);
});

test('canSell caches readiness and does not re-check within TTL', async t => {
  const jadibot = require('../src/lib/rental-jadibot');
  let checks = 0;
  const launchTenant = Object.assign(() => assert.fail('should not launch'), {
    check: async () => { checks++; },
    bootCheck: async () => true,
    root: '/tmp/mock-bundle'
  });
  const f = await setup(t, { launchTenant });
  await jadibot.bind(f.sock, launchTenant);
  assert.equal(await jadibot.canSell(f.sock), true);
  const firstChecks = checks;
  assert.equal(await jadibot.canSell(f.sock), true); // cached
  assert.equal(checks, firstChecks); // no new check
  jadibot.detach(f.sock);
  jadibot.stop();
});

// P1 #2: bootCheck must actually spawn a worker in the jail and verify it boots.
test('bootCheck passes with a valid jail bundle and returns true', async t => {
  if (process.getuid() !== 0) return;
  const { bundle } = require('./support/jadibot-jail');
  const { createLauncher } = require('../src/lib/jadibot-sandbox');
  const { root } = await bundle(t);
  const launch = createLauncher(root);
  const ok = await launch.bootCheck(30000);
  assert.equal(ok, true, 'bootCheck should pass with a valid bundle');
});

test('bootCheck fails when bin/node is non-executable', async t => {
  if (process.getuid() !== 0) return;
  const { createLauncher } = require('../src/lib/jadibot-sandbox');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'jadibot-broken-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  for (const dir of ['', 'app', 'app/src', 'app/node_modules', 'bin', 'state']) {
    await fs.mkdir(path.join(tmp, dir), { recursive: true });
    await fs.chown(path.join(tmp, dir), 0, 0);
  }
  for (const file of ['app/index.js', 'app/config.js', 'app/src/jadibot-worker.js']) {
    await fs.writeFile(path.join(tmp, file), '');
    await fs.chown(path.join(tmp, file), 0, 0);
  }
  await fs.writeFile(path.join(tmp, 'bin/node'), '');
  await fs.chown(path.join(tmp, 'bin/node'), 0, 0);
  for (let p = path.dirname(tmp); p !== '/'; p = path.dirname(p)) {
    try { await fs.chown(p, 0, 0); } catch {}
  }
  const launch = createLauncher(tmp);
  const ok = await launch.bootCheck(10000);
  assert.equal(ok, false, 'bootCheck should fail with non-executable bin/node');
});

test('canSell rejects checkout when bootCheck fails', async t => {
  const jadibot = require('../src/lib/rental-jadibot');
  const launchTenant = Object.assign(() => assert.fail('should not launch'), {
    check: async () => {},
    bootCheck: async () => false,
    root: '/tmp/broken-bundle'
  });
  const f = await setup(t, { launchTenant });
  await jadibot.bind(f.sock, launchTenant);
  assert.equal(await jadibot.canSell(f.sock), false, 'canSell should reject when bootCheck fails');
  jadibot.detach(f.sock);
  jadibot.stop();
});
