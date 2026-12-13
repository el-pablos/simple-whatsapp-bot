const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const project = path.resolve(__dirname, '..');

test('a real watcher reload with cached pre-checkout config preserves the Sewa menu and renewal', { timeout: 10000 }, async t => {
  const release = await fs.mkdtemp(path.join(os.tmpdir(), 'moonveil-reload-'));
  const commands = path.join(release, 'src/commands/main');
  await fs.mkdir(commands, { recursive: true });
  await fs.symlink(path.join(project, 'node_modules'), path.join(release, 'node_modules'));
  await fs.cp(path.join(project, 'src/lib'), path.join(release, 'src/lib'), { recursive: true });
  await fs.copyFile(path.join(project, 'config.js'), path.join(release, 'config.js'));
  const oldConfig = require(path.join(release, 'config.js'));
  // The audited old process has no checkout settings and keeps this object cached.
  delete oldConfig.rental;
  const group = '120363000000000057@g.us';
  const owner = '12025550121@s.whatsapp.net';
  oldConfig.ownerJids = [owner];
  const loader = new (require(path.join(release, 'src/lib/command-loader.js')))(commands);
  t.after(async () => { await loader.shutdown(); await fs.rm(release, { recursive: true, force: true }); });

  const handler = path.join(commands, 'sewa.js');
  await fs.writeFile(handler, "module.exports = { name: 'sewa', execute() {} };\n");
  await fs.copyFile(path.join(project, 'src/commands/main/sewaadd.js'), path.join(commands, 'sewaadd.js'));
  await loader.initialize();
  await once(loader.watcher, 'ready');
  const oldHandler = await loader.getCommand('sewa');
  const sewa = require(path.join(release, 'src/lib/sewa.js'));
  const before = await sewa.add(group, 30);
  await fs.copyFile(path.join(project, 'src/commands/main/sewa.js'), handler);
  while (!loader.stats.hotReloads) await delay(25, null, { signal: AbortSignal.timeout(2500) });
  const current = await loader.getCommand('sewa');
  assert.notEqual(current, oldHandler);
  assert.equal(require(path.join(release, 'config.js')), oldConfig);
  assert.equal(oldConfig.rental, undefined);

  const sent = [];
  const sock = { user: { id: '12025550122@s.whatsapp.net' }, async sendMessage(jid, payload) { sent.push({ jid, ...payload }); } };
  const msg = { key: { remoteJid: group, participant: owner, id: 'fixture-hot-reload' } };
  await current.execute(sock, msg, []);
  assert.deepEqual(sent.map(x => x.jid), [group]);
  assert.match(sent[0].text, /Cara sewa:/);
  for (const price of ['Rp 5.000 (ID: 7)', 'Rp 10.000 (ID: 30)', 'Rp 20.000 (ID: 60)']) assert.ok(sent[0].text.includes(price));
  await (await loader.getCommand('sewaadd')).execute(sock, msg, [group, '7']);
  const state = JSON.parse(await fs.readFile(path.join(release, 'sewa.json'), 'utf8'));
  assert.equal(state[group].expired, before.expired + 7 * 86400000);
  await current.execute(sock, msg, ['cek']);
  assert.match(sent.at(-1).text, /Status Sewa/);
  await assert.rejects(fs.access(path.join(release, '.rental')), { code: 'ENOENT' });
});
