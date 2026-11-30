import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

function stripTrailingSlash(url) {
  return url.replace(/\/+$/, '');
}

export const config = {
  botToken: (process.env.BOT_TOKEN || '').trim(),
  telegramApiBase: stripTrailingSlash(
    (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').trim()
  ),
  telegramConnectIp: (process.env.TELEGRAM_CONNECT_IP || '').trim(),
  scheduleApiBase: stripTrailingSlash(
    (process.env.SCHEDULE_API_BASE || 'https://intra.student39.ru/api').trim()
  ),
  academicYear: (process.env.ACADEMIC_YEAR || '').trim(),
  listCacheTtlMs: 12 * 60 * 60 * 1000, // 12 hours
  scheduleCacheTtlMs: 10 * 60 * 1000, // 10 minutes
  requestTimeoutMs: 25_000,
  pollTimeoutSec: 30,
};
