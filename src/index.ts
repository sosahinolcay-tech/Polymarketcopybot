import { runDaemon } from './entrypoints/daemon';

runDaemon().catch((err) => {
    // Last-resort guard. Most failures should already be handled in runOnce().
    // We still crash with non-zero so systemd/pm2 can restart.
    // eslint-disable-next-line no-console
    console.error('Fatal bootstrap error:', err);
    process.exit(1);
});
