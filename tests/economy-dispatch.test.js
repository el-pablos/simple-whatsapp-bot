const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');
const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const inspect = async (f, id = f.member) => (await f.read('rpgUser'))[id];
const text = replies => { assert.equal(replies.length, 1); return replies[0].text; };

test('economy: registration and work persist an exact EXP level-up, cooldown and inventory', async t => {
  const f = await fixture(t);
  assert.match(text(await f.send('.rpgdaftar')), /dibuat/);
  assert.deepEqual(await inspect(f), player());
  const before = player({ job: 'penebang', exp: 98, hp: 17, stamina: 44 });
  await f.seed('rpgUser', { [f.member]: before });
  const request = { id: 'job-1' };
  assert.match(text(await f.send('.kerja', request)), /\+15 EXP[\s\S]+level 2/i);
  const after = await inspect(f);
  assert.deepEqual({ level: after.level, exp: after.exp, money: after.money, hp: after.hp, stamina: after.stamina, inventory: after.inventory, cooldown: after.cooldowns.kerja },
    { level: 2, exp: 13, money: 160, hp: 120, stamina: 110, inventory: { kayu: 2 }, cooldown: Date.now() });
  await f.send('.kerja', request);
  assert.deepEqual(await inspect(f), after);
  assert.match(text(await f.send('.kerja')), /Tunggu/);
  assert.deepEqual(await inspect(f), after);
});

test('economy: optional quantity defaults only when omitted; invalid and overdraw change nothing', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ money: 1000, inventory: { kayu: 2 } }), [f.other]: player() });
  const before = await f.read('rpgUser');
  const mentions = [f.other];
  for (const invalid of ['0', '-1', '1.5', '1x', 'NaN', 'Infinity', '9007199254740992', '1000001']) {
    assert.match(text(await f.send(`.jual kayu ${invalid}`)), /angka bulat/i);
    assert.match(text(await f.send(`.beli potion ${invalid}`)), /angka bulat/i);
    assert.match(text(await f.send(`.bank simpan ${invalid}`)), /angka bulat/i);
    assert.match(text(await f.send(`.transfer @104 ${invalid}`, { mentions })), /angka bulat/i);
    assert.deepEqual(await f.read('rpgUser'), before);
  }
  assert.match(text(await f.send('.transfer @104 nope 20', { mentions })), /angka bulat|format/i);
  assert.match(text(await f.send('.transfer @104 1001', { mentions })), /gak cukup/i);
  assert.deepEqual(await f.read('rpgUser'), before);
  await f.send('.jual kayu');
  await f.send('.beli potion');
  await f.send('.bank simpan 30');
  await f.send('.bank tarik 10');
  const after = await inspect(f);
  assert.deepEqual([after.money, after.bank, after.inventory], [880, 20, { kayu: 1, potion: 1 }]);
});

test('economy: aliased concurrent transfers and duplicate delivery persist all four balances once', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', Object.fromEntries([f.owner, f.admin, f.member, f.other].map(id => [id, player()])));
  const a = f.envelope('.KiRiMmC @104 30', { id: 'a', sender: f.member, mentions: [f.other] });
  const b = f.envelope('.bayar @102 40', { id: 'b', sender: f.owner, mentions: [f.admin] });
  const replies = await f.batch(a, b, a);
  assert.equal(replies.length, 3);
  assert.ok(replies.every(r => /berhasil/i.test(r.text)));
  const state = await f.read('rpgUser');
  assert.deepEqual([f.member, f.other, f.owner, f.admin].map(jid => state[jid].money), [70, 130, 60, 140]);
  const denied = await f.batch(f.envelope('.transfer @104 60', { mentions: [f.other] }), f.envelope('.transfer @104 60', { mentions: [f.other] }));
  assert.equal(denied.filter(r => /berhasil/i.test(r.text)).length, 1);
  assert.deepEqual([(await inspect(f)).money, (await inspect(f, f.other)).money], [10, 190]);
});

test('economy: overflow in credited balance rejects the whole transfer on disk', async t => {
  const f = await fixture(t);
  const before = { [f.member]: player(), [f.other]: player({ money: Number.MAX_SAFE_INTEGER }) };
  await f.seed('rpgUser', before);
  const reply = text(await f.send('.transfer @104 1', { mentions: [f.other] }));
  assert.match(reply, /batas|gagal/i);
  assert.doesNotMatch(reply, /berhasil/i);
  assert.deepEqual(await f.read('rpgUser'), before);
});

test('economy: legacy player and guild migrate together, preserve old fields and private backups', async t => {
  const f = await fixture(t);
  const before = { [f.member]: { registered: true, money: 77, level: 5, hp: 60, inventory: { kayu: 8 }, guildId: 'lama', notes: { keep: 9 } } };
  const guilds = { lama: { id: 'lama', name: 'Lama', leader: f.member, members: [f.member], createdAt: 91, level: 3 } };
  await f.seed('rpgUser', before);
  await f.seed('rpgGuilds', guilds);
  assert.match(text(await f.send('.bank simpan 7')), /Simpan 7 MC/);
  const state = await f.read('rpgUser');
  assert.equal(state.$moonveil.schema, 1);
  assert.deepEqual(state.$moonveil.guilds, guilds);
  assert.deepEqual(state[f.member].notes, { keep: 9 });
  assert.deepEqual([state[f.member].money, state[f.member].bank, state[f.member].inventory.kayu, state[f.member].hp, state[f.member].level, state[f.member].stealOptIn], [70, 7, 8, 60, 5, false]);
  for (const [filename, original] of [['rpg-user.json', before], ['rpg-guilds.json', guilds]]) {
    const file = path.join(f.dir, `${filename}.pre-v1.bak`);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), original);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  }
  assert.match(text(await f.send('.guild info')), /Lama/);
});
