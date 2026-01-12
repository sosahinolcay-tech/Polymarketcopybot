## Configuration Reference

The bot is configured via environment variables (typically in a `.env` file).

If you're starting from scratch, run:

```bash
npm run setup
```

### Core (Required)

- **`USER_ADDRESSES`**: comma-separated list of trader wallet addresses to monitor/copy  
- **`PROXY_WALLET`**: your wallet address (EOA or Gnosis Safe proxy address)
- **`PRIVATE_KEY`**: signing key for the EOA used by the CLOB client (no `0x` prefix)
- **`MONGO_URI`**: MongoDB connection string
- **`RPC_URL`**: Polygon RPC URL
- **`USDC_CONTRACT_ADDRESS`**: Polygon USDC contract address (default is the canonical USDC on Polygon)
- **`CLOB_HTTP_URL` / `CLOB_WS_URL`**: Polymarket CLOB endpoints (use defaults unless you know what you're doing)

### Copy Strategy / Risk Limits

- **`COPY_STRATEGY`**: `PERCENTAGE` | `FIXED` | `ADAPTIVE` (default `PERCENTAGE`)
- **`COPY_SIZE`**: meaning depends on `COPY_STRATEGY`
  - `PERCENTAGE`: percent of trader order (e.g. `10.0` = 10%)
  - `FIXED`: fixed USDC amount per copied trade
  - `ADAPTIVE`: base percentage for adaptive scaling
- **`MAX_ORDER_SIZE_USD`**: hard cap per copied order
- **`MIN_ORDER_SIZE_USD`**: minimum order size to attempt
- **`TIERED_MULTIPLIERS`** (optional): e.g. `1-10:2.0,10-100:1.0,100-500:0.2,500+:0.1`

### Runtime Behavior

- **`FETCH_INTERVAL`**: base polling interval (seconds) for the monitor loop
- **`POLL_JITTER_MS`**: random +/- jitter added to polling delays to avoid perfectly fixed cadence
- **`RETRY_LIMIT`**: max retries for order placement attempts
- **`REQUEST_TIMEOUT_MS`**: HTTP request timeout for Data API + Telegram
- **`NETWORK_RETRY_LIMIT`**: retries for Data API requests (exponential backoff)
- **`DRY_RUN`**: when `true`, the executor logs intended trades but **does not place orders**
- **`LOG_LEVEL`**: `debug` | `info` | `warn` | `error`
- **`VERBOSE`**: when `true`, forces `debug` logging

### Telegram Alerts (Optional)

To enable Telegram alerts:

1. Create a bot via `@BotFather`
2. Get your bot token
3. Get your chat id (e.g., by talking to your bot and using a chat-id helper)
4. Set:
   - `TELEGRAM_ENABLED=true`
   - `TELEGRAM_BOT_TOKEN=...`
   - `TELEGRAM_CHAT_ID=...`

Alert toggles:

- **`TELEGRAM_ALERT_LARGE_TRADE`**
- **`TELEGRAM_ALERT_NEW_ACCOUNT_OUTSIZED`**
- **`TELEGRAM_ALERT_FREQUENCY_SPIKE`**
- **`TELEGRAM_ALERT_CORRELATED_NEW_ACCOUNTS`**
- **`TELEGRAM_ALERT_SUSPICIOUS_SCORE`**

### Suspicious / Insider-Like Heuristics (Heuristic, Best-Effort)

These rules are intentionally conservative and explainable. They are *not* a guarantee of wrongdoing.

- **`SUSPICIOUS_SCORE_THRESHOLD`**: 0–100 threshold for the “risk score” alert
- **Large trade rules**
  - **`ALERT_LARGE_TRADE_USD`**
  - **`ALERT_LARGE_TRADE_MULTIPLIER`** (relative to trader’s median historical trade size)
- **New account outsized trade rules**
  - **`ALERT_NEW_ACCOUNT_DAYS`**
  - **`ALERT_NEW_ACCOUNT_TRADE_USD`**
- **Frequency spike rules**
  - **`ALERT_FREQ_WINDOW_MINUTES`**
  - **`ALERT_FREQ_SPIKE_MULTIPLIER`**
- **Correlated “new accounts” rules**
  - **`ALERT_CORRELATED_WINDOW_SECONDS`**
  - **`ALERT_CORRELATED_MIN_ACCOUNTS`**

Notes:

- “Account age” is inferred from observed trade history (first time we see a trade), not from an on-chain KYC timestamp.
- “Leverage” is not available from the current Data API payload; alerts will display it as `N/A` until a reliable source is integrated.

### Internal Supervisor (Optional)

Prefer `systemd` or `pm2` for production restarts. If you still want in-process restarts:

- `INTERNAL_RESTART=true`
- `INTERNAL_RESTART_BACKOFF_MS=5000`
- `INTERNAL_RESTART_MAX_BACKOFF_MS=60000`

