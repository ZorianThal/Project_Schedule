import { config } from './config.js';

export async function callTelegram(method, payload = {}, timeoutMs = config.requestTimeoutMs) {
  const url = `${config.telegramApiBase}/bot${config.botToken}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    const desc = data?.description || `HTTP ${res.status}`;
    throw new Error(`Telegram API ${method} failed: ${desc}`);
  }
  return data.result;
}

export function getUpdates(offset, timeout = config.pollTimeoutSec) {
  return callTelegram(
    'getUpdates',
    {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query'],
    },
    (timeout + 10) * 1000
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
