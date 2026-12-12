const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-sewa-'));
const database = require('../src/lib/database');
database.basePath = dir;
const sewa = require('../src/lib/sewa');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const group = '120363000000001@g.us';
const other = '120363000000002@g.us';

test('sewa: add, get, isActive, daysLeft', async () => {
  const entry = await sewa.add(group, 7);
  assert.ok(entry.expired > Date.now());
  assert.equal(sewa.isActive(entry), true);
  assert.equal(sewa.daysLeft(entry), 7);
});

test('sewa: renew extends from current expiry, not from now', async () => {
  const before = await sewa.get(group);
  await new Promise(r => setTimeout(r, 50));
  const entry = await sewa.add(group, 7);
  // Should be ~14 days, not ~7 (extension from previous expiry)
  const days = sewa.daysLeft(entry);
  assert.ok(days >= 13 && days <= 15, `expected ~14 days, got ${days}`);
});

test('sewa: expired groups are detected', async () => {
  // Add a group that's already expired
  const data = await sewa.load();
  data['120363000000099@g.us'] = { expired: Date.now() - 1000, addedAt: Date.now() - 2000 };
  await fs.promises.writeFile(database.getFilePath('sewa'), JSON.stringify(data), { mode: 0o600 });
  const expired = await sewa.expired();
  assert.ok(expired.some(item => item.jid === '120363000000099@g.us'));
});

test('sewa: expiringSoon detects groups within 1 day', async () => {
  const data = await sewa.load();
  const soonJid = '120363000000098@g.us';
  data[soonJid] = { expired: Date.now() + 12 * 3600 * 1000, addedAt: Date.now() }; // 12 hours
  await fs.promises.writeFile(database.getFilePath('sewa'), JSON.stringify(data), { mode: 0o600 });
  const soon = await sewa.expiringSoon();
  assert.ok(soon.some(item => item.jid === soonJid));
});

test('sewa: remove deletes entry', async () => {
  await sewa.add(other, 30);
  assert.ok(await sewa.get(other));
  await sewa.remove(other);
  assert.equal(await sewa.get(other), null);
});

test('sewa: findPackage matches by id', () => {
  assert.equal(sewa.findPackage('7').days, 7);
  assert.equal(sewa.findPackage('30').days, 30);
  assert.equal(sewa.findPackage('xyz'), undefined);
});

test('sewa: formatPrice includes all packages', () => {
  const text = sewa.formatPrice();
  assert.match(text, /7 hari/);
  assert.match(text, /30 hari/);
  assert.match(text, /60 hari/);
  assert.match(text, /Rp/);
});

test('sewa: list returns all entries', async () => {
  const all = await sewa.list();
  assert.ok(all.length >= 1);
  assert.ok(all.some(item => item.jid === group));
});
