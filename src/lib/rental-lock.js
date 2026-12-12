const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { spawn } = require('node:child_process');

// flock locks the inherited open file description. The parent keeps it open for
// the whole transaction; a crash releases it without stale PID/mtime guessing.
async function acquireLock(file, seconds = '10') {
  const fd = await fs.open(`${file}.lock`, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o077)) throw new Error('Lock rental tidak privat.');
    await new Promise((resolve, reject) => {
      const child = spawn('/usr/bin/flock', ['-x', '-w', seconds, '3'], { stdio: ['ignore', 'ignore', 'ignore', fd.fd] });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? resolve() : reject(Object.assign(new Error('Rental sedang sibuk.'), { code: 'RENTAL_LOCK_UNAVAILABLE' })));
    });
    return fd;
  } catch (error) {
    await fd.close();
    throw error;
  }
}
async function withLock(file, run) {
  const fd = await acquireLock(file);
  try { return await run(); }
  finally { await fd.close(); }
}

module.exports = { withLock, acquireLock };
