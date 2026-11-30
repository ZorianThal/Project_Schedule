import http from 'node:http';
import { processUpdate } from './bot.js';
import { config } from './config.js';
import { getGroups, getTeachers } from './scheduleApi.js';
import { callTelegram, getUpdates } from './telegram.js';
import { flushUserStore, loadUserStore } from './userStore.js';

if (!config.botToken) {
  console.error('Error: BOT_TOKEN is not set. Create a .env file from .env.example.');
  process.exit(1);
}

let running = true;
let healthServer = null;

function startHealthServer() {
  const port = Number(process.env.PORT);
  if (!port) return;

  healthServer = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('OK');
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  healthServer.listen(port, '0.0.0.0', () => {
    console.log(`Health server listening on port ${port}`);
  });
}

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down...`);
  running = false;
  if (healthServer) healthServer.close();
  flushUserStore();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function main() {
  loadUserStore();
  startHealthServer();

  console.log(`Telegram API base: ${config.telegramApiBase}`);
  console.log(`Schedule API base: ${config.scheduleApiBase}`);

  const me = await callTelegram('getMe');
  console.log(`Bot connected as @${me.username} (id: ${me.id})`);

  // Pre-warm group and teacher lists in background
  Promise.all([getGroups(), getTeachers()])
    .then(([groups, teachers]) => {
      console.log(`Loaded ${groups.length} groups and ${teachers.length} teachers`);
    })
    .catch((err) => {
      console.warn('Initial schedule list warm-up failed:', err.message);
    });

  let offset = 0;
  while (running) {
    try {
      const updates = await getUpdates(offset);
      for (const update of updates) {
        offset = update.update_id + 1;
        await processUpdate(update);
      }
    } catch (err) {
      console.error('Polling error:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
