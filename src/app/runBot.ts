import connectDB, { closeDB } from '../config/db';
import { ENV } from '../config/env';
import createClobClient from '../utils/createClobClient';
import tradeExecutor, { stopTradeExecutor } from '../services/tradeExecutor';
import tradeMonitor, { stopTradeMonitor } from '../services/tradeMonitor';
import Logger from '../utils/logger';
import { performHealthCheck, logHealthCheck } from '../utils/healthCheck';

/**
 * Runs the bot until it is stopped (SIGINT/SIGTERM) or one of the core services
 * exits unexpectedly.
 *
 * Why this exists:
 * - Makes the bot testable/composable (entrypoints can supervise it)
 * - Ensures async service failures are surfaced (we await the running tasks)
 */
export async function runBot(): Promise<void> {
    const USER_ADDRESSES = ENV.USER_ADDRESSES;
    const PROXY_WALLET = ENV.PROXY_WALLET;

    await connectDB();
    Logger.startup(USER_ADDRESSES, PROXY_WALLET);

    Logger.info('Performing initial health check...');
    const healthResult = await performHealthCheck();
    logHealthCheck(healthResult);
    if (!healthResult.healthy) {
        Logger.warning('Health check reported unhealthy state; continuing startup anyway.');
    }

    Logger.info('Initializing CLOB client...');
    const clobClient = await createClobClient();
    Logger.success('CLOB client ready');

    Logger.separator();
    Logger.info('Starting trade monitor...');
    const monitorTask = tradeMonitor();

    Logger.info('Starting trade executor...');
    const executorTask = tradeExecutor(clobClient);

    // Keep the process alive and surface async failures.
    const results = await Promise.allSettled([monitorTask, executorTask]);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    if (rejected) {
        throw rejected.reason;
    }
}

export async function stopBot(): Promise<void> {
    stopTradeMonitor();
    stopTradeExecutor();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await closeDB();
}

