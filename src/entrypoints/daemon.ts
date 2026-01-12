import Logger from '../utils/logger';
import { runOnce } from './runOnce';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Simple in-process supervisor.
 *
 * In production you should still prefer a process manager (systemd/pm2) for:
 * - log management
 * - crash loops / backoff policies
 * - standardized operational workflows
 *
 * This exists as an optional, portable fallback.
 */
export async function runDaemon(): Promise<void> {
    const enabled = process.env.INTERNAL_RESTART === 'true';
    if (!enabled) {
        await runOnce();
        return;
    }

    const baseBackoffMs = parseInt(process.env.INTERNAL_RESTART_BACKOFF_MS || '5000', 10);
    const maxBackoffMs = parseInt(process.env.INTERNAL_RESTART_MAX_BACKOFF_MS || '60000', 10);

    let attempt = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            attempt += 1;
            Logger.info(`Supervisor starting bot (attempt ${attempt})...`);
            await runOnce();
            // runOnce() only returns on controlled shutdown.
            return;
        } catch (err) {
            const delay = Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, Math.min(6, attempt - 1)));
            Logger.error(
                `Bot crashed under supervisor: ${err instanceof Error ? err.message : String(err)}`
            );
            Logger.warning(`Restarting in ${Math.round(delay / 1000)}s (INTERNAL_RESTART=true)`);
            await sleep(delay);
        }
    }
}

