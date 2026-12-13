const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const UID = 65534;
const launchScript = `
set -eu
root=$1 state=$2 uid=$3
/usr/bin/mount -n --bind "$root" "$root"
/usr/bin/mount -n -o remount,bind,ro,nosuid,nodev "$root"
/usr/bin/mount -n --bind "$state" "$root/state"
/usr/bin/mount -n -o remount,bind,rw,nosuid,nodev,noexec "$root/state"
exec /usr/bin/prlimit --as=4294967296 --nofile=256 --fsize=67108864 --core=0 -- \
  /usr/bin/setpriv --no-new-privs -- /usr/sbin/chroot --userspec="$uid:$uid" --groups="$uid" "$root" \
  /bin/node --max-old-space-size=128 /app/src/jadibot-worker.js
`;

// A root-owned, clean Linux bundle is provisioned separately. Never mount the
// main checkout or its .env/state into the jail, and never fall back to fork.
function createLauncher(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || root === '/' || path.normalize(root) !== root) return null;
  async function controlled(name, directory, ancestor = false) {
    const stat = await fs.lstat(name);
    if ((directory ? !stat.isDirectory() : !stat.isFile()) || stat.uid !== 0 || ((stat.mode & 0o022) && !(ancestor && (stat.mode & 0o1000)))) throw new Error(`Bundle JadiBot tidak privat: ${path.relative(root, name) || '.'}.`);
  }
  async function check() {
    if (process.platform !== 'linux' || process.getuid() !== 0 || await fs.realpath(root) !== root) throw new Error('Batas OS JadiBot tidak siap.');
    for (let parent = path.dirname(root); parent !== '/'; parent = path.dirname(parent)) await controlled(parent, true, true);
    for (const entry of ['', 'app', 'app/src', 'app/node_modules', 'bin', 'state']) await controlled(path.join(root, entry), true);
    for (const entry of ['app/index.js', 'app/config.js', 'app/src/jadibot-worker.js']) await controlled(path.join(root, entry), false);
    const nodeStat = await fs.lstat(path.join(root, 'bin/node'));
    if (!nodeStat.isFile() || nodeStat.uid !== 0 || (nodeStat.mode & 0o022) || !(nodeStat.mode & 0o111)) throw new Error('bin/node tidak executable atau tidak privat.');
    if ((await fs.readdir(path.join(root, 'state'))).length) throw new Error('Mount point JadiBot bukan kosong.');
    // Explicit deny-list is a second guard, not a replacement for staging from a clean tree.
    for (const entry of ['app/.env', 'app/.git', 'app/.rental', 'app/session', 'app/sewa.json', 'app/uploads', 'app/logs', 'proc', 'sys']) {
      try { await fs.lstat(path.join(root, entry)); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      throw new Error('Bundle memuat path yang tidak boleh dibagi.');
    }
  }
  async function launch(ctx, leaseFd) {
    await check();
    const dir = ctx.dir;
    if (!path.isAbsolute(dir) || !/^[a-f0-9]{64}$/.test(path.basename(dir)) || dir.startsWith(root + '/') || root.startsWith(dir + '/')) throw new Error('Runtime worker tidak terpisah.');
    try {
      await fs.mkdir(dir, { mode: 0o700 });
      await fs.chown(dir, UID, UID);
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
    const stat = await fs.lstat(dir);
    if (!stat.isDirectory() || stat.uid !== UID || (stat.mode & 0o077) || await fs.realpath(dir) !== dir) throw new Error('State worker tidak privat.');
    // The lock FD stays inherited across exec. PID namespace ensures killing
    // its init also kills descendants; disconnect handles a vanished main IPC.
    return spawn('/usr/bin/unshare', ['--mount', '--propagation', 'private', '--ipc', '--pid', '--fork', '--kill-child=SIGKILL', '--',
      '/bin/sh', '-c', launchScript, 'jadibot', root, dir, String(UID)], {
      cwd: '/', stdio: ['ignore', 'ignore', 'ignore', 'ipc', leaseFd],
      env: { PATH: '/bin:/usr/bin', HOME: '/state', TMPDIR: '/state/tmp', TZ: 'Asia/Jakarta', NODE_ENV: 'production', MOONVEIL_TENANT: '1' }
    });
  }
  launch.check = check;
  launch.root = root;
  // Spawn a dummy worker in the jail to verify the bundle actually boots nonroot.
  // Any IPC message proves the worker process started; a crash before IPC means the jail is broken.
  launch.bootCheck = async function bootCheck(timeout = 20000) {
    try { await check(); } catch { return false; }
    const dummyHash = crypto.randomBytes(32).toString('hex');
    const generation = crypto.randomBytes(16).toString('hex');
    const tmpBase = path.join(os.tmpdir(), `jadibot-bootcheck-${dummyHash.slice(0, 16)}`);
    const dummyDir = path.join(tmpBase, dummyHash);
    await fs.mkdir(dummyDir, { recursive: true, mode: 0o700 });
    await fs.chown(dummyDir, UID, UID);
    const lockFile = path.join(tmpBase, '.lock');
    const handle = await fs.open(lockFile, 'wx', 0o600);
    await fs.chown(lockFile, UID, UID);
    const ctx = { dir: dummyDir };
    let settled = false, child;
    const cleanup = async () => {
      if (settled) return; settled = true;
      try { child?.kill('SIGKILL'); } catch {}
      try { await handle.close(); } catch {}
      try { await fs.rm(tmpBase, { recursive: true, force: true }); } catch {}
    };
    try {
      child = await launch(ctx, handle.fd);
    } catch { await cleanup(); return false; }
    let resolved = false;
    return new Promise(resolve => {
      const timer = setTimeout(() => { if (!resolved) { resolved = true; void cleanup(); resolve(false); } }, timeout);
      timer.unref();
      child.once('message', () => { if (resolved) return; resolved = true; clearTimeout(timer); void cleanup(); resolve(true); });
      child.once('exit', () => { if (resolved) return; resolved = true; clearTimeout(timer); void cleanup(); resolve(false); });
      child.once('error', () => { if (resolved) return; resolved = true; clearTimeout(timer); void cleanup(); resolve(false); });
      child.send({ type: 'start', generation, phoneJid: '1234567890@s.whatsapp.net', allowPairing: false }, () => {});
    });
  };
  return launch;
}
module.exports = { createLauncher };
