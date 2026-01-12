# Polymarket Copy-Trading Bot

Production-oriented copy-trading bot for Polymarket, built in TypeScript. It monitors a set of trader wallets, persists activity/positions to MongoDB, applies a configurable sizing strategy, and executes matching orders via the Polymarket CLOB client.

## Architecture Overview

At runtime the system is composed of three always-on loops:

- **Trade Monitor** (`src/services/tradeMonitor.ts`): polls Polymarket Data API for each tracked trader, deduplicates by `transactionHash`, and writes trade/position state to MongoDB.
- **Trade Executor** (`src/services/tradeExecutor.ts`): reads unprocessed trades from MongoDB and places orders on the CLOB (with configurable sizing, limits, and slippage checks).
- **Risk + Alerts** (`src/services/risk/*`, `src/services/alerts/*`): computes heuristic risk signals for new trades and (optionally) sends Telegram notifications.

State is stored in **MongoDB** (activity + positions) so the bot can restart cleanly without losing progress.

## Safety & Operational Features

- **Dry-run mode** (`DRY_RUN=true`): performs the full pipeline but **never places real orders**
- **Config-driven sizing**: percentage/fixed/adaptive sizing with caps and optional tiered multipliers
- **Network resiliency**: request timeouts + retries with exponential backoff
- **Graceful shutdown**: SIGINT/SIGTERM stop the monitor/executor and close MongoDB cleanly
- **Background execution**: examples provided for `systemd`, `pm2`, and `nohup` in `ops/`

## Quick Start

### Prerequisites

- Node.js 18+
- MongoDB (local or Atlas)
- Polygon wallet funded with USDC + POL (gas)
- Polygon RPC endpoint

### Install & Configure

```bash
npm install
npm run setup
```

### Build & Run

```bash
npm run build
npm run health-check
npm start
```

## Configuration

All configuration is done via environment variables.

- See **[`CONFIGURATION.md`](./CONFIGURATION.md)** for a full reference (including Telegram + risk heuristics).
- The setup wizard (`npm run setup`) generates a `.env` with sane defaults.
- Additional docs live in **[`docs/`](./docs/README.md)**.

## Running in the Background (VPS)

Example assets live in **`ops/`**:

- **systemd**: `ops/systemd/polymarket-copy-trading-bot.service`
- **pm2**: `ops/pm2/ecosystem.config.cjs`
- **nohup**: `ops/nohup/run.sh`

## Development

- **Run without building**: `npm run dev`
- **Run once (no supervisor wrapper)**: `npm run dev:once`
- **Simulations / analysis tools**: see `docs/` and `src/scripts/`

## Disclaimer

This software is provided for educational purposes only. Trading involves risk of loss. Use at your own risk.
