# Telegram-бот расписания (`intra.student39.ru`)

Максимально лёгкий и быстрый Telegram-бот на **Node.js (без внешних зависимостей)** с поддержкой проксирования через **Cloudflare Worker**.

## Возможности
- Поиск расписания **по группе** или **по преподавателю** (просто отправьте текст или выберите режим кнопками).
- Просмотр на **Сегодня**, **Завтра**, **Эту неделю** и **Следующую неделю**.
- Сохранение группы или преподавателя по умолчанию (`/my` и кнопка «Моё расписание»).
- Кэширование списков (12 часов) и расписания (10 минут) в памяти.
- Работа через любой **Cloudflare Worker URL** (`TELEGRAM_API_BASE`).

## Быстрый старт
1. Скопируйте `.env.example` в `.env` и заполните переменные:
   ```env
   BOT_TOKEN=123456:ABC-DEF...
   TELEGRAM_API_BASE=https://ваш-воркер.workers.dev
   ```
2. Запустите бота:
   ```bash
   npm start
   ```

## Проверка Cloudflare Worker / Deno Deploy
Если `*.workers.dev` блокируется провайдером, можно бесплатно развернуть прокси на **Deno Deploy** (`https://dash.deno.com`) из файла [deno-proxy/main.ts](deno-proxy/main.ts) и указать выданный URL (`https://<имя>.deno.dev`) в `.env` в `TELEGRAM_API_BASE`.

Для Cloudflare Worker код аналогичен:
```js
export default {
  async fetch(request) {
    const url = new URL(request.url);
    url.hostname = 'api.telegram.org';
    return fetch(new Request(url, request));
  },
};
```

## Тесты
```bash
npm test
```
