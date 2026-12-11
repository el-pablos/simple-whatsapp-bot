const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Module = require('node:module');
const { Readable } = require('node:stream');
const chatFixture = require('./support/chat-fixture');
const axios = require('axios');
const ytdlp = require('../src/lib/ytdlp');
const baileys = require('@whiskeysockets/baileys');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// Many commands reply exactly once; admin/sewa commands that also broadcast to
// the group reply twice (the announcement + the confirmation). `last` picks the
// final reply in either case, which is always the user-facing confirmation.
const last = replies => {
  assert.ok(replies.length, 'expected at least one reply');
  return replies[replies.length - 1];
};
const only = replies => {
  assert.equal(replies.length, 1, `expected exactly one reply, got ${replies.length}`);
  return replies[0];
};
const text = replies => last(replies).text;

// Deterministic media buffers generated once via the bundled ffmpeg-static, so
// the sticker/toimg conversion paths run for real (no faked ffmpeg output).
const ff = require('ffmpeg-static');
const run = (...args) => execFileSync(ff, ['-hide_banner', '-loglevel', 'error', ...args], { timeout: 8000 });
const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-dx-media-'));
run('-f', 'lavfi', '-i', 'color=c=teal:s=64x64:d=0.1', '-frames:v', '1', path.join(mediaDir, 'in.png'));
run('-i', path.join(mediaDir, 'in.png'), '-frames:v', '1', path.join(mediaDir, 'in.webp'));
const MEDIA = {
  png: fs.readFileSync(path.join(mediaDir, 'in.png')),
  webp: fs.readFileSync(path.join(mediaDir, 'in.webp'))
};
test.after(() => { try { fs.rmSync(mediaDir, { recursive: true, force: true }); } catch {} });

// Patch Module._load so that commands lazily required AFTER this hook see a
// baileys whose downloadMediaMessage returns our deterministic buffers. The
// chat-fixture does not touch baileys, so index.js still resolves the real
// module; only subsequently-required media commands are affected. Restored on
// test teardown so it never leaks into sibling tests.
function mockMediaDownload(t) {
  const original = Module._load;
  Module._load = function (name, ...rest) {
    if (name === '@whiskeysockets/baileys') {
      return {
        ...baileys,
        downloadMediaMessage: async ({ message }, mode) => {
          const bytes = message?.stickerMessage ? MEDIA.webp : MEDIA.png;
          return mode === 'stream' ? Readable.from([bytes]) : bytes;
        }
      };
    }
    return original.call(this, name, ...rest);
  };
  t.after(() => { Module._load = original; });
}

// ===========================================================================
// ADMIN COMMANDS — add, kick, promote, demote, mute, unmute, tagall,
// setsubject, setdesc, link, groupid
// ===========================================================================
test('admin: add member happy path calls groupParticipantsUpdate and mentions target', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.add 6281234567890', { sender: f.admin }));
  assert.match(reply.text, /^Added @6281234567890\.$/);
  assert.deepEqual(reply.mentions, ['6281234567890@s.whatsapp.net']);
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupParticipantsUpdate'), [
    ['groupParticipantsUpdate', f.group, ['6281234567890@s.whatsapp.net'], 'add']
  ]);
});

test('admin: add without a phone number shows usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.add', { sender: f.admin })), /Usage: \.add <phone number>/);
  assert.equal(f.calls.some(c => c[0] === 'groupParticipantsUpdate'), false);
});

test('admin: add rejects an invalid phone number', async t => {
  const f = await chatFixture(t);
  // "abc" has no digits -> phoneToJid returns null -> usage path
  assert.match(text(await f.send('.add abc', { sender: f.admin })), /Usage: \.add <phone number>/);
  assert.equal(f.calls.some(c => c[0] === 'groupParticipantsUpdate'), false);
});

test('admin: add denied for non-admin member', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.add 6281234567890', { sender: f.member })), /Only group admins can use this command/);
  assert.equal(f.calls.some(c => c[0] === 'groupParticipantsUpdate'), false);
});

test('admin: kick member happy path removes the mentioned user', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.kick', { sender: f.admin, mentions: [f.other] }));
  assert.equal(reply.text, 'Removed @104.');
  assert.deepEqual(reply.mentions, [f.other]);
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupParticipantsUpdate' && c[3] === 'remove'), [
    ['groupParticipantsUpdate', f.group, [f.other], 'remove']
  ]);
});

test('admin: kick without a target shows guidance', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.kick', { sender: f.admin })), /Tag, reply to, or provide the phone number/);
});

test('admin: kick denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.kick', { sender: f.member, mentions: [f.other] })), /Only admins can use this command/);
});

test('admin: promote and demote happy path call the right action', async t => {
  const f = await chatFixture(t);
  const promoted = only(await f.send('.promote', { sender: f.admin, mentions: [f.other] }));
  assert.match(promoted.text, /^Promoted @104 to admin\.$/);
  assert.deepEqual(promoted.mentions, [f.other]);
  const demoted = only(await f.send('.demote', { sender: f.admin, mentions: [f.other] }));
  assert.match(demoted.text, /^Demoted @104 to member\.$/);
  const actions = f.calls.filter(c => c[0] === 'groupParticipantsUpdate').map(c => c[3]);
  assert.deepEqual(actions, ['promote', 'demote']);
});

test('admin: promote without target and denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.promote', { sender: f.admin })), /Tag, reply to, or provide the phone number of the user you want to promote/);
  assert.match(text(await f.send('.promote', { sender: f.member, mentions: [f.other] })), /Only group admins can use this command/);
});

test('admin: mute and unmute toggle group setting', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.mute', { sender: f.admin })), /Group muted \(only admins can send messages\)/);
  assert.match(text(await f.send('.unmute', { sender: f.admin })), /Group unmuted \(everyone can send messages\)/);
  assert.deepEqual(
    f.calls.filter(c => c[0] === 'groupSettingUpdate'),
    [['groupSettingUpdate', f.group, 'announcement'], ['groupSettingUpdate', f.group, 'not_announcement']]
  );
});

test('admin: mute denied for non-admin and does not touch settings', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.mute', { sender: f.member })), /Only admins can use this command/);
  assert.equal(f.calls.some(c => c[0] === 'groupSettingUpdate'), false);
});

test('admin: tagall mentions every participant and defaults its text', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.tagall', { sender: f.admin }));
  assert.match(reply.text, /Tag 5 member/);
  // participants: owner, admin, member, other, bot
  assert.deepEqual(reply.mentions.sort(), [f.owner, f.admin, f.member, f.other, f.bot].sort());
});

test('admin: tagall forwards a custom message and still mentions everyone', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.tagall Rapat sekarang', { sender: f.admin }));
  assert.equal(reply.text, 'Rapat sekarang');
  assert.equal(reply.mentions.length, 5);
});

test('admin: .h alias triggers hidetag', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.h Rapat besok jam 9', { sender: f.admin }));
  assert.equal(reply.text, 'Rapat besok jam 9');
  assert.equal(reply.mentions.length, 5);
});

test('admin: tagall denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.tagall', { sender: f.member })), /Cuma admin/);
});

test('admin: setsubject updates the subject via groupUpdateSubject', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.setsubject New Hub', { sender: f.admin })), /Group subject updated/);
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupUpdateSubject'), [['groupUpdateSubject', f.group, 'New Hub']]);
});

test('admin: setsubject without an argument and denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.setsubject', { sender: f.admin })), /Please provide a new group subject/);
  assert.match(text(await f.send('.setsubject Hack', { sender: f.member })), /Only admins can use this command/);
  assert.equal(f.calls.some(c => c[0] === 'groupUpdateSubject'), false);
});

test('admin: setdesc updates the description', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.setdesc Aturan: no spam', { sender: f.admin })), /Group description updated/);
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupUpdateDescription'), [['groupUpdateDescription', f.group, 'Aturan: no spam']]);
});

test('admin: setdesc without an argument', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.setdesc', { sender: f.admin })), /Please provide a new group description/);
});

test('admin: link returns the invite code from groupInviteCode', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.link', { sender: f.admin })), /Group Link: https:\/\/chat\.whatsapp\.com\/fixture-invite-only/);
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupInviteCode'), [['groupInviteCode', f.group]]);
});

test('admin: link denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.link', { sender: f.member })), /Only admins can use this command/);
});

test('admin: groupid shows the group id for admins and is denied for members', async t => {
  const f = await chatFixture(t);
  const adminReply = text(await f.send('.groupid', { sender: f.admin }));
  assert.match(adminReply, new RegExp(f.group));
  assert.match(adminReply, /Cara Sewa|sewa/i);
  assert.match(text(await f.send('.groupid', { sender: f.member })), /Command ini cuma buat admin grup atau owner bot/);
});

// ===========================================================================
// UTILITY — menu, help, owner, performance
// ===========================================================================
test('utility: menu shows the banner and a command list', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.menu'));
  assert.match(reply, /MOONVEIL/i);
  assert.match(reply, /menu|command/i);
});

test('utility: help with no args lists commands', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.help'));
  assert.match(reply, /Ketik \*\.help <command>\* buat detail/);
  assert.match(reply, /Commands \(/);
});

test('utility: help for a known command shows its description and usage', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.help menu'));
  assert.match(reply, /Command: \.menu/);
  assert.match(reply, /Show the command list/);
  assert.match(reply, /Penggunaan/);
});

test('utility: help for an unknown command says no help', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.help nonexistent')), /Tidak ada bantuan untuk \*nonexistent\*/);
});

test('utility: owner shows owner info', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.owner'));
  assert.match(reply, /Pemilik Bot/);
  assert.match(reply, /GitHub/);
});

test('utility: performance summary works for admin', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.performance', { sender: f.admin }));
  assert.match(reply, /Bot Performance Summary/);
  assert.match(reply, /Uptime/);
  assert.match(reply, /Messages/);
});

test('utility: performance denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.performance', { sender: f.member })), /only available for the owner or group admins/);
});

test('utility: performance with unknown action lists available actions', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.performance bogus', { sender: f.admin }));
  assert.match(reply, /Unknown action: bogus/);
  assert.match(reply, /summary, full, alerts, export, reset/);
});

test('utility: performance alerts reports all-clear when no alerts', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.performance alerts', { sender: f.admin })), /All Good/);
});

// ===========================================================================
// SEWA — sewa, sewaadd, sewalist
// ===========================================================================
test('sewa: info lists the three packages', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.sewa'));
  assert.match(reply, /Sewa Bot Moonveil/);
  assert.match(reply, /7 hari/);
  assert.match(reply, /30 hari/);
  assert.match(reply, /60 hari/);
});

test('sewa: cek reports no active sewa when none exists', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.sewa cek')), /Grup ini gak punya sewa aktif/);
});

test('sewaadd: owner adds a package, persists to DB, and cek reflects it', async t => {
  const f = await chatFixture(t);
  const reply = last(await f.send(`.sewaadd ${f.group} 7`, { sender: f.owner }));
  assert.match(reply.text, /Sewa aktif/);
  assert.match(reply.text, /7 hari/);
  await f.flush();
  const db = await f.read('sewa');
  const entry = db[f.group];
  assert.ok(entry, 'sewa entry must be persisted');
  // now is Date.UTC(2025,5,19,1); 7 days later.
  assert.equal(entry.addedAt, Date.UTC(2025, 5, 19, 1));
  assert.equal(entry.expired, Date.UTC(2025, 5, 19, 1) + 7 * 86400000);
  const cek = text(await f.send('.sewa cek'));
  assert.match(cek, /Status Sewa/);
  assert.match(cek, /Sisa waktu — 7 hari/);
});

test('sewaadd: renewing extends from current expiry, not from now', async t => {
  const f = await chatFixture(t);
  await f.send(`.sewaadd ${f.group} 7`, { sender: f.owner });
  await f.flush();
  await f.send(`.sewaadd ${f.group} 7`, { sender: f.owner });
  await f.flush();
  const entry = (await f.read('sewa'))[f.group];
  // 7 + 7 = 14 days from the fixed now.
  assert.equal(entry.expired, Date.UTC(2025, 5, 19, 1) + 14 * 86400000);
});

test('sewaadd: unknown package lists the choices', async t => {
  const f = await chatFixture(t);
  const reply = last(await f.send(`.sewaadd ${f.group} 99`, { sender: f.owner }));
  assert.match(reply.text, /Paket gak ditemukan/);
  assert.match(reply.text, /7 hari/);
  await f.flush();
  assert.deepEqual(await f.read('sewa'), {});
});

test('sewaadd: denied for non-owner and writes nothing', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send(`.sewaadd ${f.group} 7`, { sender: f.member })), /Command ini cuma buat owner/);
  await f.flush();
  assert.deepEqual(await f.read('sewa'), {});
});

test('sewalist: owner sees active groups', async t => {
  const f = await chatFixture(t);
  await f.send(`.sewaadd ${f.group} 30`, { sender: f.owner });
  await f.flush();
  const reply = text(await f.send('.sewalist', { sender: f.owner }));
  assert.match(reply, /Daftar Sewa/);
  assert.match(reply, new RegExp(f.group.replace(/\./g, '\\.')));
  assert.match(reply, /30 hari/);
});

test('sewalist: empty when no sewa', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.sewalist', { sender: f.owner })), /Belum ada grup yang nyewa/);
});

test('sewalist: denied for non-owner', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.sewalist', { sender: f.member })), /Command ini cuma buat owner/);
});

// ===========================================================================
// AUTORESPONDER — addtrigger, deltrigger, listtriggers
// ===========================================================================
test('autoresponder: addtrigger text happy path persists trigger and response', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.addtrigger halo|Hai juga!', { sender: f.admin }));
  assert.match(reply, /Trigger added/);
  assert.match(reply, /"halo"/);
  assert.match(reply, /"Hai juga!"/);
  await f.flush();
  assert.deepEqual(await f.read('autoresponder'), { [f.group]: { halo: 'Hai juga!' } });
});

test('autoresponder: addtrigger fires when a non-command message includes the trigger', async t => {
  const f = await chatFixture(t);
  await f.send('.addtrigger halo|Hai juga!', { sender: f.admin });
  await f.flush();
  const fired = only(await f.send('halo semua'));
  assert.equal(fired.text, 'Hai juga!');
});

test('autoresponder: addtrigger without args shows usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.addtrigger', { sender: f.admin })), /Usage: \.addtrigger/);
});

test('autoresponder: addtrigger without a pipe shows the example usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.addtrigger halo', { sender: f.admin })), /Example: \.addtrigger hello/);
  await f.flush();
  assert.deepEqual(await f.read('autoresponder'), {});
});

test('autoresponder: addtrigger denied for non-admin and writes nothing', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.addtrigger halo|hai', { sender: f.member })), /Only admins can use this command/);
  await f.flush();
  assert.deepEqual(await f.read('autoresponder'), {});
});

test('autoresponder: addtrigger reply-to-text creates a FORWARD trigger', async t => {
  const f = await chatFixture(t);
  const quoted = { quotedMessage: { conversation: 'pesan asli' }, participant: f.other };
  const reply = text(await f.send('.addtrigger save', { sender: f.admin, quoted }));
  assert.match(reply, /Text forward trigger added/);
  await f.flush();
  const db = await f.read('autoresponder');
  assert.match(db[f.group].save, /^FORWARD:/);
});

test('autoresponder: listtriggers shows entries with descriptions', async t => {
  const f = await chatFixture(t);
  await f.send('.addtrigger halo|Hai!', { sender: f.admin });
  await f.flush();
  const reply = text(await f.send('.listtriggers', { sender: f.admin }));
  assert.match(reply, /Auto-reply triggers/);
  assert.match(reply, /"halo" → "Hai!"/);
  assert.match(reply, /Total: 1/);
});

test('autoresponder: listtriggers reports empty when none', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.listtriggers', { sender: f.admin })), /No triggers found for this group/);
});

test('autoresponder: listtriggers denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.listtriggers', { sender: f.member })), /Only admins can use this command/);
});

test('autoresponder: deltrigger removes an existing trigger from the DB', async t => {
  const f = await chatFixture(t);
  await f.send('.addtrigger halo|Hai!', { sender: f.admin });
  await f.flush();
  assert.match(text(await f.send('.deltrigger halo', { sender: f.admin })), /Trigger "halo" deleted/);
  await f.flush();
  assert.deepEqual(await f.read('autoresponder'), {});
});

test('autoresponder: deltrigger on a missing trigger reports not found', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.deltrigger nope', { sender: f.admin })), /Trigger "nope" not found/);
});

test('autoresponder: deltrigger without args shows usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.deltrigger', { sender: f.admin })), /Usage: \.deltrigger/);
});

test('autoresponder: deltrigger denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.deltrigger halo', { sender: f.member })), /Only admins can use this command/);
});

// ===========================================================================
// POLL / VOTE
// ===========================================================================
test('poll: start persists question and options and lists them', async t => {
  const f = await chatFixture(t);
  const reply = text(await f.send('.poll Makan apa?|Nasi|Mie|Sate', { sender: f.member }));
  assert.match(reply, /\*Poll Started: Makan apa\?\*/);
  assert.match(reply, /1\. Nasi/);
  assert.match(reply, /2\. Mie/);
  assert.match(reply, /3\. Sate/);
  await f.flush();
  const db = await f.read('polls');
  assert.deepEqual(db[f.group].question, 'Makan apa?');
  assert.deepEqual(db[f.group].options, ['Nasi', 'Mie', 'Sate']);
  assert.deepEqual(db[f.group].votes, {});
});

test('poll: start with fewer than three parts shows usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.poll OnlyQuestion', { sender: f.member })), /Usage: \.poll/);
  await f.flush();
  assert.deepEqual(await f.read('polls'), {});
});

test('vote: numeric and text votes are recorded in the DB', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Makan?|Nasi|Mie', { sender: f.member });
  await f.flush();
  assert.match(text(await f.send('.vote 1', { sender: f.member })), /Vote recorded: Nasi/);
  assert.match(text(await f.send('.vote Mie', { sender: f.other })), /Vote recorded: Mie/);
  await f.flush();
  const votes = (await f.read('polls'))[f.group].votes;
  assert.equal(votes[f.member], 'Nasi');
  assert.equal(votes[f.other], 'Mie');
});

test('vote: same voter overwrites their previous vote', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Q|A|B', { sender: f.member });
  await f.send('.vote 1', { sender: f.member });
  await f.send('.vote 2', { sender: f.member });
  await f.flush();
  const votes = (await f.read('polls'))[f.group].votes;
  assert.equal(votes[f.member], 'B');
  assert.equal(Object.keys(votes).length, 1);
});

test('vote: invalid option lists the valid choices', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Q|A|B', { sender: f.member });
  assert.match(text(await f.send('.vote 9', { sender: f.member })), /Invalid option\. Choose: 1\. A \| 2\. B/);
});

test('vote: no argument prompts to specify', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Q|A|B', { sender: f.member });
  assert.match(text(await f.send('.vote', { sender: f.member })), /Specify your vote/);
});

test('vote: without an active poll reports none', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.vote 1', { sender: f.member })), /No active poll/);
});

test('pollresult: tallies votes and reports totals', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Q|A|B', { sender: f.member });
  await f.send('.vote 1', { sender: f.member });
  await f.send('.vote 2', { sender: f.other });
  const reply = text(await f.send('.pollresult', { sender: f.member }));
  assert.match(reply, /\*Poll Results: Q\*/);
  assert.match(reply, /1\. A: 1/);
  assert.match(reply, /2\. B: 1/);
  assert.match(reply, /Total votes: 2/);
});

test('pollresult: without an active poll reports none', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.pollresult', { sender: f.member })), /No active poll/);
});

test('poll: close removes the poll from the DB', async t => {
  const f = await chatFixture(t);
  await f.send('.poll Q|A|B', { sender: f.member });
  await f.flush();
  assert.ok((await f.read('polls'))[f.group], 'poll exists before close');
  assert.match(text(await f.send('.poll close', { sender: f.member })), /Poll closed/);
  await f.flush();
  assert.deepEqual(await f.read('polls'), {});
});

test('poll: close without an active poll reports none', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.poll close', { sender: f.member })), /No active poll/);
});

// ===========================================================================
// WARN / UNWARN
// ===========================================================================
test('warn: admin warns a member and increments the count in the DB', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.warn @104 spamming', { sender: f.admin, mentions: [f.other] }));
  assert.match(reply.text, /@104 has been warned \(1\)/);
  assert.match(reply.text, /Reason: spamming/);
  assert.deepEqual(reply.mentions, [f.other]);
  await f.flush();
  assert.deepEqual(await f.read('warnings'), { [f.group]: { [f.other]: 1 } });
});

test('warn: repeated warnings increment the count', async t => {
  const f = await chatFixture(t);
  await f.send('.warn @104', { sender: f.admin, mentions: [f.other] });
  const reply = only(await f.send('.warn @104 off-topic', { sender: f.admin, mentions: [f.other] }));
  assert.match(reply.text, /has been warned \(2\)/);
  await f.flush();
  assert.deepEqual(await f.read('warnings'), { [f.group]: { [f.other]: 2 } });
});

test('warn: without a target shows guidance', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.warn', { sender: f.admin })), /Tag or reply to the user you want to warn/);
});

test('warn: denied for non-admin and writes nothing', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.warn @104', { sender: f.member, mentions: [f.other] })), /Only admins can use this command/);
  await f.flush();
  assert.deepEqual(await f.read('warnings'), {});
});

test('unwarn: removes one warning and cleans up zero counts', async t => {
  const f = await chatFixture(t);
  await f.send('.warn @104', { sender: f.admin, mentions: [f.other] });
  await f.send('.warn @104', { sender: f.admin, mentions: [f.other] });
  await f.flush();
  const reply = only(await f.send('.unwarn @104', { sender: f.admin, mentions: [f.other] }));
  assert.match(reply.text, /warning removed \(1 remaining\)/);
  await f.flush();
  assert.deepEqual(await f.read('warnings'), { [f.group]: { [f.other]: 1 } });
  // final unwarn clears the entry entirely
  await f.send('.unwarn @104', { sender: f.admin, mentions: [f.other] });
  await f.flush();
  assert.deepEqual(await f.read('warnings'), {});
});

test('unwarn: on a member with no warnings reports none', async t => {
  const f = await chatFixture(t);
  const reply = only(await f.send('.unwarn @104', { sender: f.admin, mentions: [f.other] }));
  assert.match(reply.text, /has no warnings/);
});

test('unwarn: without a target shows guidance', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.unwarn', { sender: f.admin })), /Tag or reply to the user you want to unwarn/);
});

test('unwarn: denied for non-admin', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.unwarn @104', { sender: f.member, mentions: [f.other] })), /Only admins can use this command/);
});

// ===========================================================================
// STICKER / TOIMG — media paths via mocked downloadMediaMessage
// ===========================================================================
test('sticker: no media explains caption, reply and URL usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.sticker')), /caption .sticker|reply medianya|URL gambar/i);
});

test('sticker: converts an own image with caption into a webp buffer', async t => {
  mockMediaDownload(t);
  const f = await chatFixture(t);
  const msg = f.envelope('.sticker', { sender: f.admin, message: { imageMessage: { caption: '.sticker' } } });
  const replies = await f.event('messages.upsert', { type: 'notify', messages: [msg] });
  const sticker = only(replies);
  assert.ok(Buffer.isBuffer(sticker.sticker), 'a sticker buffer must be sent');
  assert.equal(sticker.sticker.subarray(0, 4).toString('latin1'), 'RIFF');
  assert.equal(sticker.sticker.subarray(8, 12).toString('latin1'), 'WEBP');
});

test('sticker: URL path downloads and converts to a webp sticker', async t => {
  mockMediaDownload(t);
  // axios.get is the URL fetch path; mock it to return our PNG bytes.
  t.mock.method(axios, 'get', async () => ({ data: MEDIA.png, headers: { 'content-type': 'image/jpeg' } }));
  const f = await chatFixture(t);
  const replies = await f.send('.sticker https://example.com/img.png');
  const sticker = only(replies);
  assert.ok(Buffer.isBuffer(sticker.sticker));
  assert.equal(sticker.sticker.subarray(8, 12).toString('latin1'), 'WEBP');
});

test('toimg: no sticker explains the usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.toimg')), /Reply sticker dengan \.toimg|kirim stickernya dengan caption ini/i);
});

test('toimg: converts a replied sticker into an image buffer', async t => {
  mockMediaDownload(t);
  const f = await chatFixture(t);
  const quoted = { quotedMessage: { stickerMessage: {} }, participant: f.other };
  const replies = await f.send('.toimg', { sender: f.admin, quoted });
  const image = only(replies);
  assert.ok(Buffer.isBuffer(image.image), 'an image buffer must be sent');
  assert.equal(image.caption, 'Here is your image.');
});

test('toimg: default format is PNG; jpg option also converts', async t => {
  mockMediaDownload(t);
  const f = await chatFixture(t);
  const quoted = { quotedMessage: { stickerMessage: {} }, participant: f.other };
  // default
  const pngReply = only(await f.send('.toimg', { sender: f.admin, quoted }));
  assert.ok(Buffer.isBuffer(pngReply.image));
  // explicitly jpg — still produces a buffer image
  const jpgReply = only(await f.send('.toimg jpg', { sender: f.admin, quoted }));
  assert.ok(Buffer.isBuffer(jpgReply.image));
});

// ===========================================================================
// IG / YT / TIKTOK — invalid input + mocked network happy paths
// ===========================================================================
test('ig: invalid url shows the usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.ig not-a-url')), /Masukkan link post atau Reel Instagram publik/);
});

test('ig: non-instagram url is rejected', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.ig https://example.com/p/abc')), /Masukkan link post atau Reel Instagram publik/);
});

test('ig: public reel happy path sends the video bytes (mocked network)', async t => {
  mockMediaDownload(t);
  const mp4 = Buffer.from('000000206674797069736f6d', 'hex'); // valid ftyp box
  const video = { is_video: true, video_url: 'https://scontent-test.cdninstagram.com/video', display_url: 'https://scontent-test.cdninstagram.com/thumb' };
  const embed = (media, shortcode = 'AbCd123') =>
    `<script>s.handle({"contextJSON":${JSON.stringify(JSON.stringify({ gql_data: { shortcode_media: { shortcode, ...media } } }))}})</script>`;
  t.mock.method(axios, 'get', async (url) => {
    if (url.endsWith('/embed/')) return { data: embed(video) };
    if (url === video.video_url) return { data: mp4, headers: { 'content-type': 'video/mp4' } };
    return { data: Buffer.alloc(0), headers: {} };
  });
  const f = await chatFixture(t);
  const replies = await f.send('.ig https://www.instagram.com/reel/AbCd123/');
  assert.ok(replies.some(r => r.video && r.video.equals(mp4)), 'video bytes must be sent');
});

test('yt: invalid url reports an error', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.yt not-a-url')), /Invalid YouTube URL/);
});

test('yt: missing url reports an error', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.yt')), /Invalid YouTube URL/);
});

test('yt: happy path sends downloaded video bytes (mocked ytdlp)', async t => {
  const mp4 = Buffer.from('000000206674797069736f6d', 'hex');
  const file = path.join(mediaDir, 'yt-fixture.mp4');
  fs.writeFileSync(file, mp4);
  t.mock.method(ytdlp, 'isAvailable', async () => true);
  t.mock.method(ytdlp, 'downloadVideo', async () => ({ path: file, cleanup: async () => {} }));
  const f = await chatFixture(t);
  const replies = await f.send('.yt https://youtu.be/AbCd123_x-y');
  const video = last(replies);
  assert.ok(video.video && video.video.equals(mp4), 'downloaded video bytes must be sent');
});

test('tiktok: invalid url shows the usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.tiktok not-a-url')), /Masukkan link video TikTok yang valid/);
});

test('tiktok: missing url shows the usage', async t => {
  const f = await chatFixture(t);
  assert.match(text(await f.send('.tiktok')), /Masukkan link video TikTok yang valid/);
});

test('tiktok: happy path sends downloaded video bytes (mocked ytdlp)', async t => {
  const mp4 = Buffer.from('000000206674797069736f6d', 'hex');
  const file = path.join(mediaDir, 'tt-fixture.mp4');
  fs.writeFileSync(file, mp4);
  t.mock.method(ytdlp, 'downloadTikTokVideo', async () => ({ path: file, cleanup: async () => {} }));
  const f = await chatFixture(t);
  const replies = await f.send('.tiktok https://vt.tiktok.com/Z123abc/');
  const video = last(replies);
  assert.ok(video.video && video.video.equals(mp4), 'downloaded tiktok bytes must be sent');
});

// ===========================================================================
// SEWA GATE — expired sewa blocks non-sewa commands but allows .sewa/.owner
// ===========================================================================
test('sewa gate: expired sewa blocks other commands but allows .sewa and .owner', async t => {
  const f = await chatFixture(t);
  // Seed an already-expired sewa entry for the group.
  await f.seed('sewa', { [f.group]: { expired: Date.UTC(2025, 5, 19, 1) - 1000, addedAt: Date.UTC(2025, 5, 1) } });
  const blocked = text(await f.send('.ping', { sender: f.member }));
  assert.match(blocked, /Masa sewa bot di grup ini udah habis/);
  // .sewa and .owner are still allowed.
  assert.match(text(await f.send('.sewa', { sender: f.member })), /Sewa Bot Moonveil/);
  assert.match(text(await f.send('.owner', { sender: f.member })), /Pemilik Bot/);
});
