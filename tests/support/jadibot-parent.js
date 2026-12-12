// Run a disposable supervisor-side process; the test kills this process only.
if (require.main === module) {
  const { createLauncher } = require('../../src/lib/jadibot-sandbox');
  const { acquireLock } = require('../../src/lib/rental-lock');
  const { message } = require('./jadibot-jail');
  process.once('message', async ({ root, ctx }) => {
    const lock = await acquireLock(ctx.dir, '0');
    const child = await createLauncher(root)(ctx, lock.fd);
    const ready = message(child, 'ready');
    child.send({ ...ctx, type: 'start', allowPairing: false });
    await ready;
    const serving = message(child, 'serving');
    child.send({ type: 'serve', generation: ctx.generation });
    await serving;
    const enabled = message(child, 'enabled');
    child.send({ type: 'enable', generation: ctx.generation, expiresAt: Date.now() + 5000 });
    await enabled;
    process.send({ type: 'host-ready' }); // No key, code, real name, phone, or auth state in evidence.
  });
}
