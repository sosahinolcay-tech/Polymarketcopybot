import { ENV } from '../config/env';
import { getUserActivityModel, getUserPositionModel } from '../models/userHistory';
import fetchData from '../utils/fetchData';
import Logger from '../utils/logger';
import { assessTradeRisk, normalizeTimestampMs } from './risk/riskScorer';
import { CorrelatedNewAccountTracker } from './risk/correlationTracker';
import { sendTelegramMessage } from './alerts/telegram';
import { formatTradeAlertMessage } from './alerts/formatTradeAlert';

const USER_ADDRESSES = ENV.USER_ADDRESSES;
const TOO_OLD_TIMESTAMP = ENV.TOO_OLD_TIMESTAMP;
const FETCH_INTERVAL = ENV.FETCH_INTERVAL;
const POLL_JITTER_MS = ENV.POLL_JITTER_MS;

const correlationTracker = new CorrelatedNewAccountTracker();

if (!USER_ADDRESSES || USER_ADDRESSES.length === 0) {
    throw new Error('USER_ADDRESSES is not defined or empty');
}

/**
 * Historically Polymarket's Data API fields have varied across endpoints/versions.
 * We treat `activity.timestamp` as:
 * - epoch-ms, epoch-sec, or "hours ago" (best-effort; see normalizeTimestampMs).
 *
 * We filter out trades older than TOO_OLD_TIMESTAMP hours.
 */
const isTooOld = (rawTimestamp: number): boolean => {
    const nowMs = Date.now();
    const tsMs = normalizeTimestampMs(rawTimestamp, nowMs);
    const cutoffMs = nowMs - TOO_OLD_TIMESTAMP * 60 * 60 * 1000;
    return tsMs < cutoffMs;
};

// Create activity and position models for each user
const userModels = USER_ADDRESSES.map((address) => ({
    address,
    UserActivity: getUserActivityModel(address),
    UserPosition: getUserPositionModel(address),
}));

const init = async () => {
    const counts: number[] = [];
    for (const { address, UserActivity } of userModels) {
        const count = await UserActivity.countDocuments();
        counts.push(count);
    }
    Logger.clearLine();
    Logger.dbConnection(USER_ADDRESSES, counts);

    // Show your own positions first
    try {
        const myPositionsUrl = `https://data-api.polymarket.com/positions?user=${ENV.PROXY_WALLET}`;
        const myPositions = await fetchData(myPositionsUrl);

        // Get current USDC balance
        const getMyBalance = (await import('../utils/getMyBalance')).default;
        const currentBalance = await getMyBalance(ENV.PROXY_WALLET);

        if (Array.isArray(myPositions) && myPositions.length > 0) {
            // Calculate your overall profitability and initial investment
            let totalValue = 0;
            let initialValue = 0;
            let weightedPnl = 0;
            myPositions.forEach((pos: any) => {
                const value = pos.currentValue || 0;
                const initial = pos.initialValue || 0;
                const pnl = pos.percentPnl || 0;
                totalValue += value;
                initialValue += initial;
                weightedPnl += value * pnl;
            });
            const myOverallPnl = totalValue > 0 ? weightedPnl / totalValue : 0;

            // Get top 5 positions by profitability (PnL)
            const myTopPositions = myPositions
                .sort((a: any, b: any) => (b.percentPnl || 0) - (a.percentPnl || 0))
                .slice(0, 5);

            Logger.clearLine();
            Logger.myPositions(
                ENV.PROXY_WALLET,
                myPositions.length,
                myTopPositions,
                myOverallPnl,
                totalValue,
                initialValue,
                currentBalance
            );
        } else {
            Logger.clearLine();
            Logger.myPositions(ENV.PROXY_WALLET, 0, [], 0, 0, 0, currentBalance);
        }
    } catch (error) {
        Logger.error(`Failed to fetch your positions: ${error}`);
    }

    // Show current positions count with details for traders you're copying
    const positionCounts: number[] = [];
    const positionDetails: any[][] = [];
    const profitabilities: number[] = [];
    for (const { address, UserPosition } of userModels) {
        const positions = await UserPosition.find().exec();
        positionCounts.push(positions.length);

        // Calculate overall profitability (weighted average by current value)
        let totalValue = 0;
        let weightedPnl = 0;
        positions.forEach((pos) => {
            const value = pos.currentValue || 0;
            const pnl = pos.percentPnl || 0;
            totalValue += value;
            weightedPnl += value * pnl;
        });
        const overallPnl = totalValue > 0 ? weightedPnl / totalValue : 0;
        profitabilities.push(overallPnl);

        // Get top 3 positions by profitability (PnL)
        const topPositions = positions
            .sort((a, b) => (b.percentPnl || 0) - (a.percentPnl || 0))
            .slice(0, 3)
            .map((p) => p.toObject());
        positionDetails.push(topPositions);
    }
    Logger.clearLine();
    Logger.tradersPositions(USER_ADDRESSES, positionCounts, positionDetails, profitabilities);
};

const fetchTradeData = async () => {
    for (const { address, UserActivity, UserPosition } of userModels) {
        try {
            // Fetch trade activities from Polymarket API
            const apiUrl = `https://data-api.polymarket.com/activity?user=${address}&type=TRADE`;
            const activities = await fetchData(apiUrl);

            if (!Array.isArray(activities) || activities.length === 0) {
                continue;
            }

            // Process each activity
            for (const activity of activities) {
                // Skip if too old
                if (isTooOld(activity.timestamp)) {
                    continue;
                }

                // Check if this trade already exists in database
                const existingActivity = await UserActivity.findOne({
                    transactionHash: activity.transactionHash,
                }).exec();

                if (existingActivity) {
                    continue; // Already processed this trade
                }

                // Save new trade to database
                const newActivity = new UserActivity({
                    proxyWallet: activity.proxyWallet,
                    timestamp: activity.timestamp,
                    conditionId: activity.conditionId,
                    type: activity.type,
                    size: activity.size,
                    usdcSize: activity.usdcSize,
                    transactionHash: activity.transactionHash,
                    price: activity.price,
                    asset: activity.asset,
                    side: activity.side,
                    outcomeIndex: activity.outcomeIndex,
                    title: activity.title,
                    slug: activity.slug,
                    icon: activity.icon,
                    eventSlug: activity.eventSlug,
                    outcome: activity.outcome,
                    name: activity.name,
                    pseudonym: activity.pseudonym,
                    bio: activity.bio,
                    profileImage: activity.profileImage,
                    profileImageOptimized: activity.profileImageOptimized,
                    bot: false,
                    botExcutedTime: 0,
                });

                await newActivity.save();
                Logger.info(`New trade detected for ${address.slice(0, 6)}...${address.slice(-4)}`);

                // --- Heuristic risk scoring + optional Telegram alerting (best-effort) ---
                try {
                    const assessment = await assessTradeRisk(address, {
                        timestamp: activity.timestamp,
                        usdcSize: activity.usdcSize,
                    });

                    const occurredAtMs = normalizeTimestampMs(activity.timestamp);
                    const occurredIso = new Date(occurredAtMs).toISOString();

                    const isNewAccount =
                        assessment.stats.accountAgeDays !== undefined &&
                        assessment.stats.accountAgeDays <= ENV.ALERT_NEW_ACCOUNT_DAYS;

                    const correlationHit = correlationTracker.record({
                        traderAddress: address,
                        conditionId: activity.conditionId,
                        occurredAtMs,
                        isNewAccount,
                    });

                    const triggered =
                        (ENV.TELEGRAM_ALERT_LARGE_TRADE && assessment.triggers.largeTrade) ||
                        (ENV.TELEGRAM_ALERT_NEW_ACCOUNT_OUTSIZED &&
                            assessment.triggers.newAccountOutsized) ||
                        (ENV.TELEGRAM_ALERT_FREQUENCY_SPIKE && assessment.triggers.frequencySpike) ||
                        (ENV.TELEGRAM_ALERT_CORRELATED_NEW_ACCOUNTS && !!correlationHit) ||
                        (ENV.TELEGRAM_ALERT_SUSPICIOUS_SCORE &&
                            assessment.score >= ENV.SUSPICIOUS_SCORE_THRESHOLD);

                    // Store risk metadata for later review/debugging
                    await UserActivity.updateOne(
                        { _id: newActivity._id },
                        {
                            $set: {
                                riskScore: assessment.score,
                                riskReasons: assessment.reasons,
                            },
                        }
                    );

                    if (triggered) {
                        const msg = formatTradeAlertMessage(
                            {
                                title: activity.title,
                                eventSlug: activity.eventSlug,
                                slug: activity.slug,
                                side: activity.side,
                                usdcSize: activity.usdcSize,
                                price: activity.price,
                                transactionHash: activity.transactionHash,
                                timestampIso: occurredIso,
                                leverage: 'N/A',
                            },
                            {
                                traderAddress: address,
                                riskScore: assessment.score,
                                riskReasons: assessment.reasons,
                                correlatedNewAccounts: correlationHit?.newAccounts,
                            }
                        );

                        const sent = await sendTelegramMessage(msg);
                        if (sent) {
                            await UserActivity.updateOne(
                                { _id: newActivity._id },
                                { $set: { alertedAt: Date.now() } }
                            );
                        }
                    }
                } catch (err) {
                    Logger.warning(
                        `Risk scoring/alerting failed for ${address.slice(0, 6)}...${address.slice(-4)}: ${
                            err instanceof Error ? err.message : String(err)
                        }`
                    );
                }
            }

            // Also fetch and update positions
            const positionsUrl = `https://data-api.polymarket.com/positions?user=${address}`;
            const positions = await fetchData(positionsUrl);

            if (Array.isArray(positions) && positions.length > 0) {
                for (const position of positions) {
                    // Update or create position
                    await UserPosition.findOneAndUpdate(
                        { asset: position.asset, conditionId: position.conditionId },
                        {
                            proxyWallet: position.proxyWallet,
                            asset: position.asset,
                            conditionId: position.conditionId,
                            size: position.size,
                            avgPrice: position.avgPrice,
                            initialValue: position.initialValue,
                            currentValue: position.currentValue,
                            cashPnl: position.cashPnl,
                            percentPnl: position.percentPnl,
                            totalBought: position.totalBought,
                            realizedPnl: position.realizedPnl,
                            percentRealizedPnl: position.percentRealizedPnl,
                            curPrice: position.curPrice,
                            redeemable: position.redeemable,
                            mergeable: position.mergeable,
                            title: position.title,
                            slug: position.slug,
                            icon: position.icon,
                            eventSlug: position.eventSlug,
                            outcome: position.outcome,
                            outcomeIndex: position.outcomeIndex,
                            oppositeOutcome: position.oppositeOutcome,
                            oppositeAsset: position.oppositeAsset,
                            endDate: position.endDate,
                            negativeRisk: position.negativeRisk,
                        },
                        { upsert: true }
                    );
                }
            }
        } catch (error) {
            Logger.error(
                `Error fetching data for ${address.slice(0, 6)}...${address.slice(-4)}: ${error}`
            );
        }
    }
};

// Track if this is the first run
let isFirstRun = true;
// Track if monitor should continue running
let isRunning = true;

/**
 * Stop the trade monitor gracefully
 */
export const stopTradeMonitor = () => {
    isRunning = false;
    Logger.info('Trade monitor shutdown requested...');
};

const tradeMonitor = async () => {
    await init();
    Logger.success(`Monitoring ${USER_ADDRESSES.length} trader(s) every ${FETCH_INTERVAL}s`);
    Logger.separator();

    // On first run, mark all existing historical trades as already processed
    if (isFirstRun) {
        Logger.info('First run: marking all historical trades as processed...');
        for (const { address, UserActivity } of userModels) {
            const count = await UserActivity.updateMany(
                { bot: false },
                { $set: { bot: true, botExcutedTime: 999 } }
            );
            if (count.modifiedCount > 0) {
                Logger.info(
                    `Marked ${count.modifiedCount} historical trades as processed for ${address.slice(0, 6)}...${address.slice(-4)}`
                );
            }
        }
        isFirstRun = false;
        Logger.success('\nHistorical trades processed. Now monitoring for new trades only.');
        Logger.separator();
    }

    while (isRunning) {
        await fetchTradeData();
        if (!isRunning) break;
        const jitter = POLL_JITTER_MS > 0 ? Math.floor((Math.random() * 2 - 1) * POLL_JITTER_MS) : 0;
        const delayMs = Math.max(0, FETCH_INTERVAL * 1000 + jitter);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    Logger.info('Trade monitor stopped');
};

export default tradeMonitor;
