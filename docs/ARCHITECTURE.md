## Architecture Overview

### Goals

- **Deterministic behavior**: copy-trading decisions should be explainable and reproducible.
- **Restart safety**: state should survive process restarts without double-executing trades.
- **Operational clarity**: structured logging, health checks, and clean shutdown.

### High-level Dataflow

The bot runtime consists of three major components:

- **Monitor** (`src/services/tradeMonitor.ts`)
  - Polls Polymarket Data API for each followed trader.
  - Deduplicates trades by `transactionHash`.
  - Persists trader activity and positions to MongoDB.
  - Computes heuristic risk signals and optionally sends Telegram alerts.

- **Executor** (`src/services/tradeExecutor.ts`)
  - Reads unprocessed trades from MongoDB.
  - Computes order size via the configured copy strategy (`src/config/copyStrategy.ts`).
  - Places orders via the Polymarket CLOB client (`@polymarket/clob-client`).
  - Supports `DRY_RUN=true` to disable real order placement.

- **Alerts/Risk** (`src/services/alerts/*`, `src/services/risk/*`)
  - Produces explainable risk signals and notifications.
  - Designed to be best-effort: alert failures should never crash trading.

### Persistence Model

MongoDB stores:

- **Trader activities** (per trader collection): trade events and bot-processing metadata.
- **Trader positions** (per trader collection): latest known positions state.

This allows clean restarts and prevents reprocessing of historical trades.

### Safety Controls

- **Sizing + caps**: configured limits for min/max order size and strategy-based scaling.
- **Slippage guard**: BUY logic avoids copying when price has moved too far.
- **Dry-run**: execute the pipeline without placing orders.

