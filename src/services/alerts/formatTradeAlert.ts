import { UserActivityInterface } from '../../interfaces/User';

export interface TradeAlertContext {
    traderAddress: string;
    riskScore?: number;
    riskReasons?: string[];
    correlatedNewAccounts?: string[];
}

function shortAddr(addr: string): string {
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function escapeHtml(input: string): string {
    return input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export function formatTradeAlertMessage(
    trade: Pick<
        UserActivityInterface,
        'title' | 'eventSlug' | 'slug' | 'side' | 'usdcSize' | 'price' | 'transactionHash'
    > & { timestampIso?: string; leverage?: string },
    ctx: TradeAlertContext
): string {
    const marketSlug = trade.eventSlug || trade.slug;
    const marketUrl = marketSlug ? `https://polymarket.com/event/${marketSlug}` : undefined;
    const txUrl = trade.transactionHash ? `https://polygonscan.com/tx/${trade.transactionHash}` : undefined;

    const lines: string[] = [];
    lines.push(`<b>⚠️ Polymarket Copy-Trading Alert</b>`);
    lines.push(``);
    lines.push(`<b>Trader</b>: <code>${escapeHtml(ctx.traderAddress)}</code> (${escapeHtml(shortAddr(ctx.traderAddress))})`);
    if (trade.title) lines.push(`<b>Market</b>: ${escapeHtml(trade.title)}`);
    if (marketUrl) lines.push(`<b>Link</b>: ${escapeHtml(marketUrl)}`);
    lines.push(`<b>Side</b>: ${escapeHtml(trade.side || 'UNKNOWN')}`);
    lines.push(`<b>Size</b>: $${trade.usdcSize.toFixed(2)}`);
    if (Number.isFinite(trade.price)) lines.push(`<b>Price</b>: $${trade.price.toFixed(4)}`);
    lines.push(`<b>Leverage</b>: ${escapeHtml(trade.leverage || 'N/A')}`);
    if (trade.timestampIso) lines.push(`<b>Time</b>: ${escapeHtml(trade.timestampIso)}`);
    if (txUrl) lines.push(`<b>Tx</b>: ${escapeHtml(txUrl)}`);

    if (ctx.riskScore !== undefined) {
        lines.push(``);
        lines.push(`<b>Risk Score</b>: ${ctx.riskScore}/100`);
    }
    if (ctx.riskReasons && ctx.riskReasons.length > 0) {
        lines.push(`<b>Signals</b>:`);
        for (const r of ctx.riskReasons.slice(0, 6)) {
            lines.push(`- ${escapeHtml(r)}`);
        }
    }
    if (ctx.correlatedNewAccounts && ctx.correlatedNewAccounts.length > 0) {
        lines.push(``);
        lines.push(`<b>Correlated new accounts</b>: ${ctx.correlatedNewAccounts.length}`);
        lines.push(ctx.correlatedNewAccounts.map(shortAddr).map(escapeHtml).join(', '));
    }

    return lines.join('\n');
}

