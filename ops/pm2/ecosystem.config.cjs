module.exports = {
  apps: [
    {
      name: "polymarket-copy-trading-bot",
      script: "dist/index.js",
      cwd: "/opt/polymarket-copy-trading-bot",
      instances: 1,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      restart_delay: 5000,
      env: {
        NODE_ENV: "production",
      },
      // Option A: load variables from an .env file (recommended)
      // Requires: pm2 start ecosystem.config.cjs --env production
      // and your process manager user can read the file.
      env_file: "/opt/polymarket-copy-trading-bot/.env",
    },
  ],
};

