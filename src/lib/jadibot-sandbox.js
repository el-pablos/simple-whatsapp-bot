const fs = require('node:fs/promises');
const path = require('node:path');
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
  return launch;
}
module.exports = { createLauncher };
