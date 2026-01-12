## Operations (VPS / Production)

This document describes recommended operational practices for running the bot on a VPS.

### Recommended Process Management

Use one of:

- **systemd** (recommended on Ubuntu/Debian): `ops/systemd/polymarket-copy-trading-bot.service`
- **pm2**: `ops/pm2/ecosystem.config.cjs`
- **nohup** (basic): `ops/nohup/run.sh`

### Environment Variables

All configuration is via environment variables. See `CONFIGURATION.md`.

Minimum production requirements:

- `.env` file is **not** committed (gitignored)
- File permissions:

```bash
chmod 600 .env
```

### Logs

- App logs are written to `./logs/` by default (daily log file).
- If you use systemd, also rely on `journalctl` for process-level logs.

Log rotation (example) is already documented in `docs/legacy/DEPLOYMENT.md` if you want the full template.

### Health Check

Run:

```bash
npm run health-check
```

This validates:

- MongoDB connectivity
- RPC availability
- USDC balance checks
- Polymarket Data API availability

### Running Safely

- Start with **`DRY_RUN=true`** for wiring validation.
- Keep conservative sizing limits initially (`MAX_ORDER_SIZE_USD`, `COPY_SIZE`).
- Enable Telegram alerts once you’re confident the pipeline behaves as expected.

