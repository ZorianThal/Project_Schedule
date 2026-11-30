import http from 'node:http';
import https from 'node:https';
import { config } from './config.js';

const httpsAgent = new https.Agent({
  keepAlive: true,
  family: 4,
});

function postJson(urlString, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const isHttps = url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const body = JSON.stringify(payload);

    const options = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: 'POST',
      timeout: timeoutMs,
      family: 4,
      agent: isHttps ? httpsAgent : undefined,
      headers: {
        Host: url.host,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    if (config.telegramConnectIp) {
      options.servername = url.hostname;
      options.lookup = (_hostname, opts, cb) => {
        if (typeof opts === 'function') {
          return opts(null, config.telegramConnectIp, 4);
        }
        if (opts && opts.all) {
          return cb(null, [{ address: config.telegramConnectIp, family: 4 }]);
        }
        return cb(null, config.telegramConnectIp, 4);
      };
    }

    const req = transport.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let data = null;
        try {
          data = JSON.parse(raw);
        } catch {
          // handled below
        }
        if (res.statusCode < 200 || res.statusCode >= 300 || !data?.ok) {
          const desc = data?.description || `HTTP ${res.statusCode}`;
          return reject(new Error(desc));
        }
        resolve(data.result);
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

export async function callTelegram(method, payload = {}, timeoutMs = config.requestTimeoutMs) {
  const url = `${config.telegramApiBase}/bot${config.botToken}/${method}`;
  try {
    return await postJson(url, payload, timeoutMs);
  } catch (err) {
    throw new Error(`Telegram API ${method} failed: ${err.message}`);
  }
}

export function getUpdates(offset, timeout = config.pollTimeoutSec) {
  return callTelegram(
    'getUpdates',
    {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query'],
    },
    (timeout + 15) * 1000
  );
}

export function sendMessage(chatId, text, replyMarkup) {
  const payload = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return callTelegram('sendMessage', payload);
}

export function editMessageText(chatId, messageId, text, replyMarkup) {
  const payload = {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return callTelegram('editMessageText', payload);
}

export function answerCallbackQuery(callbackQueryId, text) {
  const payload = { callback_query_id: callbackQueryId };
  if (text) payload.text = text;
  return callTelegram('answerCallbackQuery', payload);
}
