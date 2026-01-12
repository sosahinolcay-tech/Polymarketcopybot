import { ENV } from '../../config/env';
import { UserActivityInterface } from '../../interfaces/User';
import { getUserActivityModel } from '../../models/userHistory';

export interface TraderHistoryStats {
    firstSeenAtMs?: number;
    accountAgeDays?: number;
    medianTradeUsd?: number;
    recentTradesInWindow?: number;
    baselineTradesInWindow?: number;
}

export interface RiskAssessment {
    score: number; // 0-100
    reasons: string[];
    stats: TraderHistoryStats;
    triggers: {
        largeTrade: boolean;
        newAccountOutsized: boolean;
        frequencySpike: boolean;
    };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function median(values: number[]): number | undefined {
    const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    if (v.length === 0) return undefined;
    const mid = Math.floor(v.length / 2);
    return v.length % 2 === 0 ? (v[mid - 1] + v[mid]) / 2 : v[mid];
}

/**
 * Polymarket Data API fields have historically varied across endpoints.
 * We normalize timestamps to epoch-ms for consistent heuristics.
 *
 * Heuristic:
 * - If >= 1e12 assume epoch-ms.
 * - Else if >= 1e9 assume epoch-seconds.
 * - Else treat as "hours ago" (best-effort) and convert: now - hoursAgo.
 */
export function normalizeTimestampMs(raw: number, nowMs: number = Date.now()): number {
    if (!Number.isFinite(raw) || raw <= 0) return nowMs;
    if (raw >= 1e12) return raw;
    if (raw >= 1e9) return raw * 1000;
    // hours ago (best-effort)
    return nowMs - raw * 60 * 60 * 1000;
}

export async function assessTradeRisk(
    traderAddress: string,
    trade: Pick<UserActivityInterface, 'timestamp' | 'usdcSize'>
): Promise<RiskAssessment> {
    const model = getUserActivityModel(traderAddress);
    const nowMs = Date.now();

    // Pull a small history sample for fast heuristics.
    const recent = await model
        .find({ type: 'TRADE' })
        .sort({ _id: -1 })
        .limit(250)
        .exec();

    const first = await model
        .findOne({ type: 'TRADE' })
        .sort({ _id: 1 })
        .exec();

    const firstSeenAtMs = first ? normalizeTimestampMs(first.timestamp ?? nowMs, nowMs) : undefined;
    const accountAgeDays =
        firstSeenAtMs !== undefined ? Math.max(0, (nowMs - firstSeenAtMs) / DAY_MS) : undefined;

    const sizes = recent
        .map((t) => t.usdcSize)
        .filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    const medianTradeUsd = median(sizes);

    const windowMs = ENV.ALERT_FREQ_WINDOW_MINUTES * 60 * 1000;
    const recentTradesInWindow = recent.filter(
        (t) => nowMs - normalizeTimestampMs(t.timestamp ?? nowMs, nowMs) <= windowMs
    ).length;

    // Baseline: 24h window or the configured window (whichever is larger), scaled down.
    const baselineWindowMs = Math.max(24 * 60 * 60 * 1000, windowMs);
    const baselineTradesInWindow = recent.filter(
        (t) => nowMs - normalizeTimestampMs(t.timestamp ?? nowMs, nowMs) <= baselineWindowMs
    ).length;

    const stats: TraderHistoryStats = {
        firstSeenAtMs,
        accountAgeDays,
        medianTradeUsd,
        recentTradesInWindow,
        baselineTradesInWindow,
    };

    let score = 0;
    const reasons: string[] = [];

    // Rule 1: large trade relative to history
    const largeThreshold =
        medianTradeUsd !== undefined
            ? Math.max(ENV.ALERT_LARGE_TRADE_USD, medianTradeUsd * ENV.ALERT_LARGE_TRADE_MULTIPLIER)
            : ENV.ALERT_LARGE_TRADE_USD;
    const largeTrade = trade.usdcSize >= largeThreshold && trade.usdcSize >= ENV.ALERT_LARGE_TRADE_USD;
    if (largeTrade) {
        score += 35;
        reasons.push(
            `Large trade: $${trade.usdcSize.toFixed(2)} >= $${largeThreshold.toFixed(2)} (median≈$${(medianTradeUsd ?? 0).toFixed(2)})`
        );
    }

    // Rule 2: new account outsized trade
    const newAccountOutsized =
        (accountAgeDays !== undefined ? accountAgeDays <= ENV.ALERT_NEW_ACCOUNT_DAYS : false) &&
        trade.usdcSize >= ENV.ALERT_NEW_ACCOUNT_TRADE_USD;
    if (newAccountOutsized) {
        score += 30;
        reasons.push(
            `New account outsized trade: age≈${accountAgeDays?.toFixed(1)}d <= ${ENV.ALERT_NEW_ACCOUNT_DAYS}d and size=$${trade.usdcSize.toFixed(2)}`
        );
    }

    // Rule 3: sudden frequency spike (very heuristic)
    // Compare trades in the configured window vs (baseline trades / baseline window) scaled to window.
    let frequencySpike = false;
    if (baselineTradesInWindow > 0) {
        const expectedInWindow = (baselineTradesInWindow * windowMs) / baselineWindowMs;
        frequencySpike =
            recentTradesInWindow >= Math.max(3, expectedInWindow * ENV.ALERT_FREQ_SPIKE_MULTIPLIER);
    } else {
        // If we have no baseline, require a minimal burst to trigger
        frequencySpike = recentTradesInWindow >= 8;
    }
    if (frequencySpike) {
        score += 20;
        reasons.push(
            `Trade frequency spike: ${recentTradesInWindow} trades in last ${ENV.ALERT_FREQ_WINDOW_MINUTES}m`
        );
    }

    score = Math.max(0, Math.min(100, score));

    return {
        score,
        reasons,
        stats,
        triggers: { largeTrade, newAccountOutsized, frequencySpike },
    };
}

