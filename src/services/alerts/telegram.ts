import axios from 'axios';
import { ENV } from '../../config/env';
import Logger from '../../utils/logger';

export interface TelegramSendOptions {
    disableWebPagePreview?: boolean;
    silent?: boolean;
}

/**
 * Best-effort Telegram sender. This is intentionally non-throwing: alerting must not
 * crash the trading loop.
 */
export async function sendTelegramMessage(
    text: string,
    opts: TelegramSendOptions = {}
): Promise<boolean> {
    if (!ENV.TELEGRAM_ENABLED) return false;

    const token = ENV.TELEGRAM_BOT_TOKEN;
    const chatId = ENV.TELEGRAM_CHAT_ID;

    if (!token || !chatId) {
        Logger.warning('Telegram is enabled but TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID is missing');
        return false;
    }

    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
        await axios.post(
            url,
            {
                chat_id: chatId,
                text,
                parse_mode: 'HTML',
                disable_web_page_preview: opts.disableWebPagePreview ?? true,
                disable_notification: opts.silent ?? false,
            },
            { timeout: ENV.REQUEST_TIMEOUT_MS }
        );
        return true;
    } catch (err) {
        Logger.warning(`Telegram send failed: ${err instanceof Error ? err.message : String(err)}`);
        return false;
    }
}

