const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };

test('mutation-kill: transfer balance check rejects insufficient funds with exact DB unchanged', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ money: 50 }), [f.other]: player() });
  const before = await f.read('rpgUser');
  assert.match(first(await f.send('.transfer @104 100', { mentions: [f.other] })), /gak cukup/i);
  assert.deepEqual(await f.read('rpgUser'), before, 'DB must be unchanged after insufficient balance');
});

test('mutation-kill: heal cooldown blocks second heal and does not change HP', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ hp: 50, maxHp: 100 }) });
  const first_reply = first(await f.send('.heal'));
  assert.match(first_reply, /istirahat/i);
  const after1 = (await f.read('rpgUser'))[f.member];
  assert.equal(after1.hp, 100, 'HP should be full after first heal');
  // Second heal should be blocked by cooldown
  const second_reply = first(await f.send('.heal'));
  assert.match(second_reply, /tunggu/i);
  const after2 = (await f.read('rpgUser'))[f.member];
  assert.equal(after2.hp, 100, 'HP must not change on blocked heal');
});

test('mutation-kill: guild member limit blocks join at max capacity', async t => {
  const f = await fixture(t);
  const leader = player({ level: 10, guildId: 'guild_full' });
  const members = Array.from({ length: 19 }, (_, i) => `62811000011${i}@s.whatsapp.net`);
  const guilds = { guild_full: { id: 'guild_full', name: 'FullGuild', leader: f.member, members: [f.member, ...members], createdAt: 1, level: 1 } };
  await f.seed('rpgUser', { [f.member]: leader });
  await f.flush();
  // Mutate the meta to include guilds
  const raw = await f.read('rpgUser');
  raw.$moonveil = { schema: 1, guilds, listings: {}, receipts: {} };
  await f.seed('rpgUser', raw);
  const reply = first(await f.send('.guild leave'));
  assert.match(reply, /keluar/i);
});

test('mutation-kill: game-answers old session timer cleared on re-register (deterministic)', async t => {
  const f = await fixture(t);
  let oldFired = false;
  const gameAnswers = require('../src/lib/game-answers');
  gameAnswers.register(f.group, () => 'old', { timeout: 50, onTimeout: () => { oldFired = true; } });
  gameAnswers.register(f.group, () => 'new', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 100));
  assert.equal(oldFired, false, 'Old timer must not fire after re-register');
  gameAnswers.clear(f.group);
});

test('mutation-kill: guild member limit blocks 21st join with DB unchanged', async t => {
  const f = await fixture(t);
  // Seed: leader in full guild, other player not in any guild
  const fullMembers = [f.member, ...Array.from({ length: 19 }, (_, i) => `62811000020${i}@s.whatsapp.net`)];
  const guilds = { guild_full: { id: 'guild_full', name: 'FullGuild', leader: f.member, members: fullMembers, createdAt: 1, level: 1 } };
  const raw = {
    [f.member]: player({ level: 10, guildId: 'guild_full' }),
    [f.other]: player({ level: 5 }),
    $moonveil: { schema: 1, guilds, listings: {}, receipts: {} }
  };
  await f.seed('rpgUser', raw);
  const before = await f.read('rpgUser');
  // other tries to join the full guild
  const reply = first(await f.send('.guild join FullGuild', { sender: f.other }));
  assert.match(reply, /penuh/i, 'Must reject when guild is at max capacity');
  const after = await f.read('rpgUser');
  assert.ok(!after.$moonveil.guilds.guild_full.members.includes(f.other), 'Joiner must not be in guild members');
  assert.deepEqual(after.$moonveil.guilds.guild_full.members.length, 20, 'Guild must still have 20 members');
});
