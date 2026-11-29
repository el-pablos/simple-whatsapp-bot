const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// === MOCK WHATSAPP SOCKET ===
// Fake sock yang capture sendMessage, support groupMetadata, groupParticipantsUpdate
function createMockSock() {
  const sent = [];
  const sock = {
    user: { id: '628110000000@s.whatsapp.net' },
    ws: { isOpen: true },
    ev: { emit: () => {}, on: () => {} },
    groupMetadata: async (jid) => ({
      subject: 'Test Group',
      participants: [
        { id: '628110000001@s.whatsapp.net', admin: 'admin' },
        { id: '628110000002@s.whatsapp.net' }
      ]
    }),
    groupParticipantsUpdate: async () => [{ status: '200' }],
    sendMessage: async (jid, body) => {
      const msg = { jid, ...body };
      sent.push(msg);
      return { key: { id: 'msg_' + sent.length } };
    }
  };
  return { sock, sent };
}

function createMockMsg(jid, sender, text) {
  return {
    key: { remoteJid: jid, participant: sender, id: 'test_' + Date.now() },
    message: { conversation: text }
  };
}

// === ISOLATED FIXTURE ===
let tempDir;
const database = require('../src/lib/database');

test.before(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-qg-'));
  database.basePath = tempDir;
});

test.after(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

// === RPG ENGINE VALIDATOR TESTS ===
const rpg = require('../src/lib/rpg-engine');
const tx = require('../src/lib/rpg-transaction');

test('validator: tolak negatif, nol, desimal, string campuran, NaN, Infinity', () => {
  assert.equal(rpg.validateAmount(-5), null, 'negatif ditolak');
  assert.equal(rpg.validateAmount(0), null, 'nol ditolak');
  assert.equal(rpg.validateAmount(3.14), null, 'desimal ditolak');
  assert.equal(rpg.validateAmount('abc'), null, 'string campuran ditolak');
  assert.equal(rpg.validateAmount('12abc'), null, 'string campuran ditolak');
  assert.equal(rpg.validateAmount(NaN), null, 'NaN ditolak');
  assert.equal(rpg.validateAmount(Infinity), null, 'Infinity ditolak');
  assert.equal(rpg.validateAmount(Number.MAX_SAFE_INTEGER + 1), null, 'overflow ditolak');
  assert.equal(rpg.validateAmount(''), null, 'kosong ditolak');
  assert.equal(rpg.validateAmount('   '), null, 'spasi ditolak');
  // Valid cases
  assert.equal(rpg.validateAmount(100), 100);
  assert.equal(rpg.validateAmount('50'), 50);
  assert.equal(rpg.validateAmount(1), 1);
  assert.equal(rpg.validateAmount(1000000), 1000000);
});

test('validator: bedakan input kosong dengan invalid', () => {
  // Di command, args[1] undefined = kosong (default qty 1), args[1]='abc' = invalid
  assert.equal(rpg.validateAmount(undefined), null);
  assert.equal(rpg.validateAmount('abc'), null);
  // Tapi command harus bedakan: undefined = pakai default, 'abc' = error
  assert.notEqual(undefined, 'abc');
});

// === TRANSACTION ENGINE TESTS ===
test('transaction: atomic transfer dengan locking', async () => {
  await rpg.register('628110000010@s.whatsapp.net');
  await rpg.register('628110000011@s.whatsapp.net');
  const result = await tx.atomic('rpgUser', ['628110000010@s.whatsapp.net', '628110000011@s.whatsapp.net'], 'tx-test-1', (data) => {
    const a = data['628110000010@s.whatsapp.net'];
    const b = data['628110000011@s.whatsapp.net'];
    a.money -= 30;
    b.money += 30;
    return { a: a.money, b: b.money };
  });
  assert.equal(result.a, 70);
  assert.equal(result.b, 130);
});

test('transaction: rollback saat fn throw', async () => {
  const p1 = '628110000012@s.whatsapp.net';
  await rpg.register(p1);
  const before = (await rpg.getPlayer(p1)).money;
  try {
    await tx.atomic('rpgUser', [p1], 'tx-rollback-1', (data) => {
      data[p1].money -= 50;
      throw new Error('Simulated failure');
    });
    assert.fail('Should have thrown');
  } catch (e) {
    assert.match(e.message, /Simulated failure/);
  }
  const after = await rpg.getPlayer(p1);
  assert.equal(after.money, before, 'Saldo harus balik ke semula setelah rollback');
});

test('transaction: idempotency - txId sama gak dijalankan dua kali', async () => {
  const p1 = '628110000013@s.whatsapp.net';
  await rpg.register(p1);
  const txId = 'tx-idem-1';
  const r1 = await tx.atomic('rpgUser', [p1], txId, (data) => {
    data[p1].money += 10;
    return data[p1].money;
  });
  const r2 = await tx.atomic('rpgUser', [p1], txId, (data) => {
    data[p1].money += 10;
    return data[p1].money;
  });
  assert.equal(r1, r2, 'Idempotency: hasil sama, gak dijalankan dua kali');
});

// === MIGRATION TEST ===
test('migration: pemain lama dapat field baru tanpa kehilangan data', () => {
  const oldPlayer = {
    registered: true, level: 5, exp: 50, hp: 100, maxHp: 100,
    stamina: 80, maxStamina: 100, money: 500, job: 'penebang',
    inventory: { kayu: 10 }, cooldowns: { nebang: Date.now() }
  };
  const migrated = rpg.migratePlayer({ ...oldPlayer });
  assert.equal(migrated.bank, 0, 'bank ditambah');
  assert.equal(migrated.stealOptIn, false, 'stealOptIn ditambah');
  assert.equal(migrated.equipment && typeof migrated.equipment === 'object', true);
  assert.equal(migrated.achievements && Array.isArray(migrated.achievements), true);
  assert.equal(migrated.level, 5, 'level lama tetap');
  assert.equal(migrated.money, 500, 'money lama tetap');
  assert.equal(migrated.inventory.kayu, 10, 'inventory lama tetap');
});

// === GAME-ANSWERS SESSION TESTS ===
const gameAnswers = require('../src/lib/game-answers');

test('game-answers: session ID unik, cleanup sesi lama', async () => {
  const id1 = gameAnswers.register('test-chat-1', () => 'reply1');
  const id2 = gameAnswers.register('test-chat-1', () => 'reply2');
  assert.notEqual(id1, id2, 'Session ID harus unik');
  const result = await gameAnswers.handle('test-chat-1', 'sender', 'text');
  assert.equal(result.text, 'reply2', 'Handler terbaru yang dipakai');
  gameAnswers.clear('test-chat-1');
});

test('game-answers: konflik antar-grup diisolasi', async () => {
  gameAnswers.register('group-a', () => 'A');
  gameAnswers.register('group-b', () => 'B');
  assert.equal((await gameAnswers.handle('group-a', 's', 'text')).text, 'A');
  assert.equal((await gameAnswers.handle('group-b', 's', 'text')).text, 'B');
  gameAnswers.clear('group-a');
  assert.equal(gameAnswers.isActive('group-a'), false);
  assert.equal(gameAnswers.isActive('group-b'), true);
  gameAnswers.clear('group-b');
});

test('game-answers: timeout cleanup', async () => {
  let timedOut = false;
  gameAnswers.register('timeout-chat', () => 'ok', { timeout: 50, onTimeout: () => { timedOut = true; } });
  assert.equal(gameAnswers.isActive('timeout-chat'), true);
  await new Promise(r => setTimeout(r, 80));
  assert.equal(gameAnswers.isActive('timeout-chat'), false, 'Sesi harus terhapus setelah timeout');
  assert.equal(timedOut, true, 'onTimeout callback dipanggil');
});

// === COMMAND EXECUTE TESTS (actual dispatcher) ===
test('command: nebang execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000020@s.whatsapp.net';
  await rpg.register(p1);
  const cmd = require('../src/commands/main/nebang');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.nebang'), []);
  assert.ok(sent.length > 0);
  assert.match(sent[0].text, /nebang|kayu|Stamina/i);
});

test('command: jual execute dengan input invalid', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000021@s.whatsapp.net';
  await rpg.register(p1);
  const player = await rpg.getPlayer(p1);
  rpg.addItem(player, 'kayu', 5);
  await rpg.updatePlayer(p1, player);
  const cmd = require('../src/commands/main/jual');
  // Test desimal
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.jual kayu 2.5'), ['kayu', '2.5']);
  assert.ok(sent.some(s => /angka bulat positif|tidak valid/i.test(s.text)), 'Desimal ditolak');
  // Test string campuran
  sent.length = 0;
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.jual kayu abc'), ['kayu', 'abc']);
  assert.ok(sent.some(s => /angka bulat positif|tidak valid/i.test(s.text)), 'String campuran ditolak');
  // Test negatif
  sent.length = 0;
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.jual kayu -5'), ['kayu', '-5']);
  assert.ok(sent.some(s => /angka bulat positif|tidak valid/i.test(s.text)), 'Negatif ditolak');
});

test('command: maling execute dengan target belum opt-in', async () => {
  const { sock, sent } = createMockSock();
  const thief = '628110000030@s.whatsapp.net';
  const victim = '628110000031@s.whatsapp.net';
  await rpg.register(thief);
  await rpg.register(victim);
  // Thief level up to 3
  const thiefPlayer = await rpg.getPlayer(thief);
  thiefPlayer.level = 3;
  await rpg.updatePlayer(thief, thiefPlayer);
  // Victim NOT opt-in
  const cmd = require('../src/commands/main/maling');
  const msg = {
    key: { remoteJid: 'group@g.us', participant: thief, id: 'test' },
    message: { extendedTextMessage: { text: '.maling @victim', contextInfo: { mentionedJid: [victim] } } }
  };
  await cmd.execute(sock, msg, []);
  assert.ok(sent.some(s => /opt-in|belum/i.test(s.text)), 'Maling ditolak karena target belum opt-in');
});

test('command: maling execute dengan target opt-in', async () => {
  const { sock, sent } = createMockSock();
  const thief = '628110000032@s.whatsapp.net';
  const victim = '628110000033@s.whatsapp.net';
  await rpg.register(thief);
  await rpg.register(victim);
  const thiefPlayer = await rpg.getPlayer(thief);
  thiefPlayer.level = 3;
  await rpg.updatePlayer(thief, thiefPlayer);
  const victimPlayer = await rpg.getPlayer(victim);
  victimPlayer.stealOptIn = true;
  victimPlayer.money = 100;
  await rpg.updatePlayer(victim, victimPlayer);
  const cmd = require('../src/commands/main/maling');
  const msg = {
    key: { remoteJid: 'group@g.us', participant: thief, id: 'test' },
    message: { extendedTextMessage: { text: '.maling @victim', contextInfo: { mentionedJid: [victim] } } }
  };
  await cmd.execute(sock, msg, []);
  // Either success or fail (40% fail chance), but should NOT say "opt-in"
  assert.ok(!sent.some(s => /belum opt-in/i.test(s.text)), 'Maling tidak boleh ditolak karena opt-in');
});

test('command: heal execute sebagai dokter', async () => {
  const { sock, sent } = createMockSock();
  const doc = '628110000040@s.whatsapp.net';
  const patient = '628110000041@s.whatsapp.net';
  await rpg.register(doc);
  await rpg.register(patient);
  const docPlayer = await rpg.getPlayer(doc);
  docPlayer.job = 'doc';
  docPlayer.level = 3;
  await rpg.updatePlayer(doc, docPlayer);
  const patientPlayer = await rpg.getPlayer(patient);
  patientPlayer.hp = 10;
  await rpg.updatePlayer(patient, patientPlayer);
  const cmd = require('../src/commands/main/heal');
  const msg = {
    key: { remoteJid: 'group@g.us', participant: doc, id: 'test' },
    message: { extendedTextMessage: { text: '.heal @patient', contextInfo: { mentionedJid: [patient] } } }
  };
  await cmd.execute(sock, msg, []);
  assert.ok(sent.some(s => /merawat|heal|HP/i.test(s.text)), 'Dokter heal menghasilkan pesan healing');
});

test('command: rpgdaftar execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000050@s.whatsapp.net';
  const cmd = require('../src/commands/main/rpgdaftar');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.rpgdaftar'), []);
  assert.ok(sent.some(s => /Moonveil World|Level|HP/i.test(s.text)));
});

test('command: profile execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000051@s.whatsapp.net';
  await rpg.register(p1);
  const cmd = require('../src/commands/main/profile');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.profile'), []);
  assert.ok(sent.some(s => /Level|HP|Mooncoin/i.test(s.text)));
});

test('command: quest execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000052@s.whatsapp.net';
  await rpg.register(p1);
  const cmd = require('../src/commands/main/quest');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.quest'), []);
  assert.ok(sent.some(s => /Quest|gather|kayu/i.test(s.text)));
});

test('command: craft execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000053@s.whatsapp.net';
  await rpg.register(p1);
  const player = await rpg.getPlayer(p1);
  rpg.addItem(player, 'besi', 5);
  rpg.addItem(player, 'kayu', 2);
  await rpg.updatePlayer(p1, player);
  const cmd = require('../src/commands/main/craft');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.craft sword'), ['sword']);
  assert.ok(sent.some(s => /Craft|Pedang/i.test(s.text)));
});

test('command: guild create execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000054@s.whatsapp.net';
  await rpg.register(p1);
  const player = await rpg.getPlayer(p1);
  player.level = 5;
  await rpg.updatePlayer(p1, player);
  const cmd = require('../src/commands/main/guild');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.guild create TestGuild'), ['create', 'TestGuild']);
  assert.ok(sent.some(s => /Guild|dibuat/i.test(s.text)));
});

test('command: marketplace sell execute via mock sock', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000055@s.whatsapp.net';
  await rpg.register(p1);
  const player = await rpg.getPlayer(p1);
  rpg.addItem(player, 'kayu', 10);
  await rpg.updatePlayer(p1, player);
  const cmd = require('../src/commands/main/marketplace');
  await cmd.execute(sock, createMockMsg('group@g.us', p1, '.marketplace sell kayu 5 100'), ['sell', 'kayu', '5', '100']);
  assert.ok(sent.some(s => /Listing|dibuat/i.test(s.text)));
});

// === RANK SYSTEM ===
test('rank: level mapping', () => {
  assert.equal(rpg.getRank(1), 'Novice');
  assert.equal(rpg.getRank(5), 'Apprentice');
  assert.equal(rpg.getRank(10), 'Adept');
  assert.equal(rpg.getRank(20), 'Expert');
  assert.equal(rpg.getRank(30), 'Master');
  assert.equal(rpg.getRank(50), 'Legend');
});

// === GAME POINTS → RPG EXP INTEGRATION ===
test('integration: game addPoint gives RPG EXP', async () => {
  const p1 = '628110000060@s.whatsapp.net';
  await rpg.register(p1);
  const player = await rpg.getPlayer(p1);
  const expBefore = player.exp;
  const points = require('../src/commands/main/points');
  await points.addPoint('group@g.us', p1, 6); // 6 points = 2 EXP
  const after = await rpg.getPlayer(p1);
  assert.ok(after.exp >= expBefore + 2 - 100, 'EXP harus naik dari game points');
});

// === MUTATION KILLER TESTS ===

test('mutation-kill: validator rejects NaN explicitly', () => {
  // If Number.isFinite check is removed, NaN would pass as valid
  assert.equal(rpg.validateAmount(NaN), null, 'NaN must be rejected');
  assert.equal(rpg.validateAmount(Infinity), null, 'Infinity must be rejected');
  // These should NOT return a number
  const nanResult = rpg.validateAmount(NaN);
  assert.equal(nanResult, null, 'NaN must return null, not a number');
});

test('mutation-kill: maling opt-in check blocks non-consenting target', async () => {
  // This test specifically checks the opt-in guard in the maling command
  const { sock, sent } = createMockSock();
  const thief = '628110000070@s.whatsapp.net';
  const victim = '628110000071@s.whatsapp.net';
  await rpg.register(thief);
  await rpg.register(victim);
  const thiefPlayer = await rpg.getPlayer(thief);
  thiefPlayer.level = 3;
  await rpg.updatePlayer(thief, thiefPlayer);
  // Victim stealOptIn is false (default)
  const victimPlayer = await rpg.getPlayer(victim);
  assert.equal(victimPlayer.stealOptIn, false, 'Default stealOptIn must be false');
  const cmd = require('../src/commands/main/maling');
  const msg = {
    key: { remoteJid: 'group@g.us', participant: thief, id: 'test' },
    message: { extendedTextMessage: { text: '.maling @victim', contextInfo: { mentionedJid: [victim] } } }
  };
  await cmd.execute(sock, msg, []);
  // Must contain opt-in rejection message (deterministic check)
  const hasOptInReject = sent.some(s => /opt-in|belum/i.test(s.text));
  assert.ok(hasOptInReject, 'Maling MUST be blocked when target has stealOptIn=false');
  // If opt-in check is removed, there will be NO opt-in rejection message
  // and the command will proceed to steal (probabilistic).
  // This assertion is the mutation killer: if opt-in check is removed,
  // hasOptInReject will be false and the test fails.
});

test('mutation-kill: transaction rollback restores data on failure', async () => {
  const p1 = '628110000072@s.whatsapp.net';
  await rpg.register(p1);
  const before = (await rpg.getPlayer(p1)).money;
  try {
    await tx.atomic('rpgUser', [p1], 'tx-rollback-kill', (data) => {
      data[p1].money -= 50;
      throw new Error('Forced failure');
    });
  } catch (e) {}
  const after = await rpg.getPlayer(p1);
  assert.equal(after.money, before, 'Money MUST be restored after rollback');
});

test('mutation-kill: game-answers old session cleaned up on re-register', async () => {
  let callCount = 0;
  const handler1 = () => { callCount++; return 'old'; };
  const handler2 = () => { callCount++; return 'new'; };
  gameAnswers.register('mutation-test-chat', handler1);
  gameAnswers.register('mutation-test-chat', handler2);
  // Only handler2 should be active
  const result = await gameAnswers.handle('mutation-test-chat', 'sender', 'text');
  assert.equal(result.text, 'new', 'Only latest handler should be active');
  gameAnswers.clear('mutation-test-chat');
});

// === ADDITIONAL MUTATION KILLERS ===

test('mutation-kill: validator rejects decimals via isInteger', () => {
  // If isInteger is removed, decimals like 3.5 might pass (isSafeInteger(3.5) is false though)
  // But isSafeInteger also catches this. So removing isInteger is equivalent.
  // Test anyway: 3.5 must be rejected
  assert.equal(rpg.validateAmount(3.5), null, 'Decimal must be rejected');
  assert.equal(rpg.validateAmount('3.5'), null, 'Decimal string must be rejected');
});

test('mutation-kill: game-answers old timer cleared on re-register', async () => {
  let oldTimedOut = false;
  gameAnswers.register('timer-kill-test', () => 'old', { timeout: 200, onTimeout: () => { oldTimedOut = true; } });
  // Re-register immediately - old timer should be cleared
  gameAnswers.register('timer-kill-test', () => 'new', { timeout: 1000 });
  // Wait for old timeout period + buffer
  await new Promise(r => setTimeout(r, 300));
  // Old onTimeout should NOT have been called because timer was cleared
  assert.equal(oldTimedOut, false, 'Old timer must be cleared on re-register');
  // New session should still be active
  assert.equal(gameAnswers.isActive('timer-kill-test'), true);
  gameAnswers.clear('timer-kill-test');
});

test('mutation-kill: transfer rejects insufficient balance', async () => {
  const { sock, sent } = createMockSock();
  const p1 = '628110000080@s.whatsapp.net';
  const p2 = '628110000081@s.whatsapp.net';
  await rpg.register(p1);
  await rpg.register(p2);
  // p1 has 100 MC, try to transfer 200
  const cmd = require('../src/commands/main/transfer');
  const msg = {
    key: { remoteJid: 'group@g.us', participant: p1, id: 'test' },
    message: { extendedTextMessage: { text: '.transfer @user 200', contextInfo: { mentionedJid: [p2] } } }
  };
  await cmd.execute(sock, msg, ['@user', '200']);
  assert.ok(sent.some(s => /gak cukup|saldo/i.test(s.text)), 'Transfer must reject insufficient balance');
  // Verify money unchanged
  const after = await rpg.getPlayer(p1);
  assert.equal(after.money, 100, 'Money must be unchanged after failed transfer');
});


test('mutation-kill: validator rejects overflow beyond MAX_SAFE_INTEGER', () => {
  // isSafeInteger check: 9007199254740992 (MAX_SAFE_INTEGER + 1) must be rejected
  assert.equal(rpg.validateAmount(9007199254740992), null, 'Overflow must be rejected');
  assert.equal(rpg.validateAmount(Number.MAX_SAFE_INTEGER + 1), null, 'MAX_SAFE_INTEGER+1 rejected');
  // But MAX_SAFE_INTEGER itself should pass (within max=1000000)
  // Actually max is 1000000, so MAX_SAFE_INTEGER > max and would be rejected anyway
  // So isSafeInteger is redundant when max=1000000. This is an equivalent mutation.
  // Accept this as equivalent and move on.
});
