// Timer lifecycle tests for src/lib/game-answers.js.
// Covers: active timer count, auto-timeout, cleanup on re-register,
// hot-reload isolation, and no leaked timer handle after clear().
//
// The module keeps its `sessions` Map private, so counts are verified
// through the public API (isActive/getSession) over distinct chat IDs.
// For timer-cleared assertions we read the stable `_destroyed` flag on the
// Timeout object returned by setTimeout — `true` after clearTimeout — as the
// deterministic "process timer tracking" signal, avoiding flaky time-based waits.

const test = require('node:test');
const assert = require('node:assert/strict');

const MODULE_PATH = require.resolve('../src/lib/game-answers');

// Always require the currently-cached module instance. Each test cleans up
// its own sessions so the shared module-level Map stays empty between tests.
const load = () => require(MODULE_PATH);

// `_destroyed` is set to true by clearTimeout() on a Timeout. Stable across
// Node majors and the most direct way to prove a timer was actually cleared.
const isDestroyed = (timer) => Boolean(timer && timer._destroyed);

test('timer count: 3 distinct chat IDs → 3 active sessions, clear all → 0 active', async () => {
  const ga = load();
  const chats = ['count-a', 'count-b', 'count-c'];
  const ids = [];
  const timers = [];

  for (const chat of chats) {
    const id = ga.register(chat, () => 'ok', { timeout: 60000 });
    ids.push(id);
    timers.push(ga.getSession(chat).timer);
  }

  // Exactly 3 active sessions: each active, each owning a live, distinct timer.
  for (const chat of chats) {
    assert.equal(ga.isActive(chat), true, `${chat} must be active after register`);
    assert.equal(ga.hasActiveGame(chat), true, `${chat} must report hasActiveGame`);
    assert.ok(ga.getSession(chat), `${chat} must have a session object`);
  }
  assert.equal(new Set(ids).size, 3, 'session IDs must be 3 distinct values');
  assert.equal(new Set(timers).size, 3, 'each session must own a distinct timer object');
  for (const t of timers) assert.equal(isDestroyed(t), false, 'registered timers must be live');

  // Control: a chat we never registered must be inactive (no over-counting).
  assert.equal(ga.isActive('count-never'), false, 'unregistered chat must not be active');

  for (const chat of chats) ga.clear(chat);

  // 0 active: every session gone, every key inactive.
  for (const chat of chats) {
    assert.equal(ga.isActive(chat), false, `${chat} must be inactive after clear`);
    assert.equal(ga.getSession(chat), null, `${chat} session must be deleted after clear`);
  }
});

test('lifecycle: session auto-deletes after timeout and isActive becomes false', async () => {
  const ga = load();
  let timedOut = 0;
  const chat = 'life-auto';

  ga.register(chat, () => 'ok', { timeout: 100, onTimeout: () => { timedOut++; } });
  assert.equal(ga.isActive(chat), true, 'session active immediately after register');
  assert.ok(ga.getSession(chat).timer, 'session carries a pending timer');

  // Advance real time past the 100ms timeout (no fake-timer library available).
  await new Promise(r => setTimeout(r, 160));

  assert.equal(ga.isActive(chat), false, 'session must auto-delete after timeout fires');
  assert.equal(ga.getSession(chat), null, 'session object must be gone after timeout');
  assert.equal(timedOut, 1, 'onTimeout callback must fire exactly once');
});

test('cleanup on re-register: the old timer is cleared (destroyed), not left pending', () => {
  const ga = load();
  const chat = 'rereg-cleanup';
  let oldFired = false;

  ga.register(chat, () => 'old', { timeout: 10000, onTimeout: () => { oldFired = true; } });
  const oldTimer = ga.getSession(chat).timer;
  const oldId = ga.getSession(chat).id;
  assert.equal(isDestroyed(oldTimer), false, 'old timer must be live before re-register');

  // Re-register the same chat: register() must clearTimeout the old session.
  const newId = ga.register(chat, () => 'new', { timeout: 10000 });

  // Deterministic proof the old timer was cleared — no waiting required.
  assert.equal(isDestroyed(oldTimer), true, 'old timer must be destroyed on re-register');
  assert.notEqual(newId, oldId, 're-register must mint a fresh session id');

  const fresh = ga.getSession(chat);
  assert.equal(fresh.id, newId, 'active session must be the newly registered one');
  assert.notEqual(fresh.timer, oldTimer, 'new session must own a different timer object');
  assert.equal(isDestroyed(fresh.timer), false, 'new timer must be live');

  ga.clear(chat);
  assert.equal(oldFired, false, 'cleared old timer must never fire its onTimeout');
});

test('hot reload: deleting require cache yields a fresh module-level Map (old sessions not carried over)', () => {
  // Begin from a guaranteed-fresh module instance.
  delete require.cache[MODULE_PATH];
  const gaOld = require(MODULE_PATH);
  const chat = 'reload-chat';

  gaOld.register(chat, () => 'old', { timeout: 60000 });
  assert.equal(gaOld.isActive(chat), true, 'old instance must hold the registered session');
  assert.ok(gaOld.getSession(chat), 'old instance exposes the session');

  // Simulate a hot reload: drop the module from cache and re-require.
  // The module-level `const sessions = new Map()` re-runs, producing an
  // empty Map unrelated to the previous instance.
  delete require.cache[MODULE_PATH];
  const gaNew = require(MODULE_PATH);

  assert.notEqual(gaNew, gaOld, 'a fresh module instance must be created on reload');
  assert.equal(gaNew.isActive(chat), false, 'fresh module Map must NOT carry over old sessions');
  assert.equal(gaNew.getSession(chat), null, 'fresh module must have no trace of the old session');
  assert.equal(gaNew.register('reload-probe', () => 'x'), 1, 'fresh module session counter restarts at 1');

  // Clean up the orphaned timer still held by the old instance.
  gaOld.clear(chat);
  gaNew.clear('reload-probe');
});

test('no leak: clear() destroys the pending timer ref (no leaked handle)', () => {
  const ga = load();
  const chat = 'leak-after-clear';

  ga.register(chat, () => 'ok', { timeout: 60000 });
  const timer = ga.getSession(chat).timer;
  assert.equal(isDestroyed(timer), false, 'timer must be live before clear');
  assert.equal(ga.isActive(chat), true, 'session active before clear');

  ga.clear(chat);

  assert.equal(ga.isActive(chat), false, 'session must be inactive after clear');
  assert.equal(ga.getSession(chat), null, 'session must be removed from the Map');
  assert.equal(isDestroyed(timer), true, 'pending timer must be destroyed — no leaked handle');
});
