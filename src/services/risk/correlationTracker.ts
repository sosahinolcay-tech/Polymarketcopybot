import { ENV } from '../../config/env';

export interface CorrelatedTradeInput {
    traderAddress: string;
    conditionId: string;
    occurredAtMs: number;
    isNewAccount: boolean;
}

export interface CorrelationHit {
    conditionId: string;
    newAccounts: string[];
    windowSeconds: number;
}

/**
 * In-memory correlation tracker.
 *
 * Why in-memory? We only need short windows (minutes) for "many new accounts
 * entering the same market at once" alerts, and we don't want MongoDB writes
 * in the hot path just for alerting.
 *
 * Trade-off: process restart clears this cache (acceptable for heuristic alerts).
 */
export class CorrelatedNewAccountTracker {
    private readonly byCondition = new Map<
        string,
        Array<{ traderAddress: string; occurredAtMs: number; isNewAccount: boolean }>
    >();

    record(trade: CorrelatedTradeInput): CorrelationHit | undefined {
        const windowMs = ENV.ALERT_CORRELATED_WINDOW_SECONDS * 1000;
        const cutoff = Date.now() - windowMs;

        const list = this.byCondition.get(trade.conditionId) ?? [];
        list.push({
            traderAddress: trade.traderAddress,
            occurredAtMs: trade.occurredAtMs,
            isNewAccount: trade.isNewAccount,
        });

        // prune
        const pruned = list.filter((t) => t.occurredAtMs >= cutoff);
        this.byCondition.set(trade.conditionId, pruned);

        const newAccounts = Array.from(
            new Set(pruned.filter((t) => t.isNewAccount).map((t) => t.traderAddress))
        );

        if (newAccounts.length >= ENV.ALERT_CORRELATED_MIN_ACCOUNTS) {
            return {
                conditionId: trade.conditionId,
                newAccounts,
                windowSeconds: ENV.ALERT_CORRELATED_WINDOW_SECONDS,
            };
        }

        return undefined;
    }
}

