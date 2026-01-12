import Logger from '../utils/logger';
import { runBot, stopBot } from '../app/runBot';

let isShuttingDown = false;

async function gracefulShutdown(signal: string, exitCode: number = 0) {
    if (isShuttingDown) {
        Logger.warning('Shutdown already in progress, forcing exit...');
        process.exit(1);
    }
    isShuttingDown = true;

    Logger.separator();
    Logger.info(`Received ${signal}, initiating graceful shutdown...`);

    try {
        await stopBot();
        Logger.success('Graceful shutdown completed');
        process.exit(exitCode);
    } catch (err) {
        Logger.error(`Error during shutdown: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
    }
}

export async function runOnce(): Promise<void> {
    process.on('unhandledRejection', (reason: unknown, promise: Promise<unknown>) => {
        Logger.error(`Unhandled Rejection at: ${promise}, reason: ${String(reason)}`);
    });

    process.on('uncaughtException', (error: Error) => {
        Logger.error(`Uncaught Exception: ${error.message}`);
        gracefulShutdown('uncaughtException', 1).catch(() => process.exit(1));
    });

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));
    process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));

    try {
        await runBot();
        // If runBot() returns, something stopped the bot normally.
        await gracefulShutdown('runBot-exit', 0);
    } catch (err) {
        Logger.error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
        await gracefulShutdown('fatal-error', 1);
    }
}

