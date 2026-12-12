const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');

async function bundle(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mv-jailed-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'jail');
  const project = path.resolve(__dirname, '../..');
  for (const target of ['app', 'app/tests/support', 'bin', 'etc', 'state']) await fs.mkdir(path.join(root, target), { recursive: true, mode: 0o755 });
  const app = f => path.join(root, 'app', f);
  // Clean source paths only; never copy the ambient worktree, sessions, or .env.
  for (const item of ['index.js', 'config.js', 'package.json', 'src', 'assets']) await fs.cp(path.join(project, item), app(item), { recursive: true, mode: require('node:fs').constants.COPYFILE_FICLONE });
  await fs.rename(app('src/jadibot-worker.js'), app('src/jadibot-worker-core.js'));
  await fs.writeFile(app('src/jadibot-worker.js'), "require('../tests/support/jadibot-transport');\n", { mode: 0o644 });
  await fs.copyFile(path.join(__dirname, 'jadibot-transport.js'), app('tests/support/jadibot-transport.js'));
  await fs.cp(path.join(project, 'node_modules'), app('node_modules'), { recursive: true, verbatimSymlinks: true, mode: require('node:fs').constants.COPYFILE_FICLONE });
  await fs.copyFile(process.execPath, path.join(root, 'bin/node'));
  await fs.chown(path.join(root, 'bin/node'), 0, 0);
  await fs.chmod(path.join(root, 'bin/node'), 0o755);
  const libs = new Set(execFileSync('/usr/bin/ldd', [process.execPath], { encoding: 'utf8' }).match(/\/[^\s()]+\.so(?:[.0-9]*)/g));
  for (const lib of libs) {
    const target = path.join(root, lib);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(lib, target);
  }
  await fs.mkdir(path.join(root, 'etc/ld.so.conf.d'), { recursive: true });
  await fs.writeFile(path.join(root, 'etc/ld.so.conf'), [...new Set([...libs].map(path.dirname))].join('\n') + '\n');
  execFileSync('/usr/sbin/ldconfig', ['-r', root]);
  // If dotenv runs by mistake in a worker this would change seller config.
  // The worker changes cwd to /state; no real credentials are in this trap.
  return { dir, root };
}
function message(child, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`Worker did not emit ${type}`)), 12000);
    function listen(msg) { if (msg.type === type) done(null, msg); }
    function exit(code, signal) { done(new Error(`Worker exited before ${type}: ${code}/${signal}`)); }
    function done(error, msg) {
      clearTimeout(timer);
      child.off('message', listen);
      child.off('exit', exit);
      child.off('error', done);
      if (error) reject(error); else resolve(msg);
    }
    child.on('message', listen);
    child.once('exit', exit);
    child.once('error', done);
  });
}
async function stop(child, ctx) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, 'exit');
  child.send({ type: 'stop', generation: ctx.generation }, () => {});
  const kill = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await exit; } finally { clearTimeout(kill); }
}
module.exports = { bundle, message, stop };
