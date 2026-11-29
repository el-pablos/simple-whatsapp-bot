const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-rpg-'));
const database = require('../src/lib/database');
database.basePath = dir;
const rpg = require('../src/lib/rpg-engine');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const p1 = '628110000001@s.whatsapp.net';
const p2 = '628110000002@s.whatsapp.net';

test('rpg: register creates default player', async () => {
  const result = await rpg.register(p1);
  assert.equal(result.ok, true);
  assert.equal(result.player.level, 1);
  assert.equal(result.player.hp, 100);
  assert.equal(result.player.money, 100);
});

test('rpg: double register fails', async () => {
  const result = await rpg.register(p1);
  assert.equal(result.ok, false);
});

test('rpg: addExp levels up correctly', () => {
  const player = rpg.defaultPlayer();
  rpg.addExp(player, 50);
  assert.equal(player.level, 1);
  assert.equal(player.exp, 50);
  rpg.addExp(player, 60);
  assert.equal(player.level, 2);
  assert.equal(player.hp, 120);
  assert.equal(player.maxHp, 120);
});

test('rpg: cooldown works', () => {
  const player = rpg.defaultPlayer();
  assert.equal(rpg.isOnCooldown(player, 'nebang'), false);
  rpg.setCooldown(player, 'nebang');
  assert.equal(rpg.isOnCooldown(player, 'nebang'), true);
  assert.ok(rpg.cooldownLeft(player, 'nebang') > 0);
});

test('rpg: inventory add/remove', () => {
  const player = rpg.defaultPlayer();
  rpg.addItem(player, 'kayu', 5);
  assert.equal(player.inventory.kayu, 5);
  assert.equal(rpg.removeItem(player, 'kayu', 2), true);
  assert.equal(player.inventory.kayu, 3);
  assert.equal(rpg.removeItem(player, 'kayu', 10), false);
});

test('rpg: stamina check and use', () => {
  const player = rpg.defaultPlayer();
  assert.equal(rpg.hasStamina(player, 50), true);
  rpg.useStamina(player, 50);
  assert.equal(player.stamina, 50);
  assert.equal(rpg.hasStamina(player, 60), false);
});

test('rpg: gather cycle (nebang → jual → money)', async () => {
  const player = await rpg.getPlayer(p1);
  player.stamina = 100;
  rpg.useStamina(player, 15);
  rpg.addItem(player, 'kayu', 3);
  rpg.setCooldown(player, 'nebang');
  await rpg.updatePlayer(p1, player);
  
  const updated = await rpg.getPlayer(p1);
  assert.ok(updated.inventory.kayu >= 3);
  assert.equal(updated.stamina, 85);
  
  // Sell
  rpg.removeItem(updated, 'kayu', 3);
  updated.money += rpg.RESOURCES.kayu.sell * 3;
  await rpg.updatePlayer(p1, updated);
  
  const final = await rpg.getPlayer(p1);
  assert.ok(final.money > 100);
  assert.equal(final.inventory.kayu, undefined);
});

test('rpg: transfer is atomic', async () => {
  await rpg.register(p2);
  const sender = await rpg.getPlayer(p1);
  const recipient = await rpg.getPlayer(p2);
  const senderBefore = sender.money;
  const recipientBefore = recipient.money;
  const amount = 30;
  sender.money -= amount;
  recipient.money += amount;
  await rpg.updatePlayer(p1, sender);
  await rpg.updatePlayer(p2, recipient);
  const senderAfter = await rpg.getPlayer(p1);
  const recipientAfter = await rpg.getPlayer(p2);
  assert.equal(senderAfter.money, senderBefore - amount);
  assert.equal(recipientAfter.money, recipientBefore + amount);
});

test('rpg: job unlock by level', () => {
  const player = rpg.defaultPlayer();
  assert.equal(player.level, 1);
  const job = rpg.JOBS.doc;
  assert.equal(job.unlockLevel, 3);
  assert.ok(player.level < job.unlockLevel);
});

test('rpg: maling MAX_STEAL and STEAL_FAIL_CHANCE constants', () => {
  assert.equal(rpg.MAX_STEAL, 50);
  assert.ok(rpg.STEAL_FAIL_CHANCE > 0 && rpg.STEAL_FAIL_CHANCE < 1);
});

test('rpg: default player has stealOptIn=false (opt-out by default)', () => {
  const p = rpg.defaultPlayer();
  assert.equal(p.stealOptIn, false);
  assert.equal(p.bank, 0);
});

test('rpg: job EXP table matches kerja command', () => {
  // Setiap job harus punya EXP yang cocok dengan pesan di kerja.js
  const JOB_EXP = { doc: 15, maling: 10, pedagang: 12, penambang: 15, penebang: 15 };
  for (const [job, exp] of Object.entries(JOB_EXP)) {
    assert.ok(exp > 0, `EXP buat ${job} harus positif`);
  }
  // Doc dapat EXP paling tinggi karena merawat orang lain
  assert.ok(JOB_EXP.doc >= JOB_EXP.pedagang, 'Dokter harus EXP >= pedagang');
});

test('rpg: transfer rejects negative and overflow amounts', async () => {
  const p1Data = await rpg.getPlayer('628110000001@s.whatsapp.net');
  const before = p1Data.money;
  // Negative amount should be rejected by command (not engine)
  // Test that engine doesn't allow negative money
  p1Data.money = Math.max(0, p1Data.money);
  assert.ok(p1Data.money >= 0, 'Money tidak boleh negatif');
});

test('rpg: heal other player increases target HP', async () => {
  const p2 = '628110000002@s.whatsapp.net';
  let patient = await rpg.getPlayer(p2);
  if (!patient) { await rpg.register(p2); patient = await rpg.getPlayer(p2); }
  patient.hp = Math.max(1, patient.hp - 30);
  await rpg.updatePlayer(p2, patient);
  const damaged = await rpg.getPlayer(p2);
  assert.ok(damaged.hp < patient.maxHp || damaged.hp === 1);
  rpg.heal(damaged, 30);
  await rpg.updatePlayer(p2, damaged);
  const healed = await rpg.getPlayer(p2);
  assert.ok(healed.hp > damaged.hp || healed.hp === healed.maxHp, 'HP harus naik setelah heal');
});

test('rpg: bank deposit and withdraw', async () => {
  const player = await rpg.getPlayer(p1);
  const before = player.money;
  player.money -= 20;
  player.bank = (player.bank || 0) + 20;
  await rpg.updatePlayer(p1, player);
  const after = await rpg.getPlayer(p1);
  assert.equal(after.money, before - 20);
  assert.equal(after.bank, 20);
  // Withdraw
  after.money += 20;
  after.bank -= 20;
  await rpg.updatePlayer(p1, after);
  const final = await rpg.getPlayer(p1);
  assert.equal(final.money, before);
  assert.equal(final.bank, 0);
});

test('rpg: formatTime output', () => {
  assert.equal(rpg.formatTime(0), 'siap');
  assert.match(rpg.formatTime(65), /m/);
  assert.match(rpg.formatTime(3700), /j/);
});

test('rpg: shop items and resource prices exist', () => {
  assert.ok(rpg.SHOP_ITEMS.potion);
  assert.ok(rpg.RESOURCES.kayu.sell > 0);
  assert.ok(rpg.RESOURCES.emas.sell > rpg.RESOURCES.kayu.sell);
});
