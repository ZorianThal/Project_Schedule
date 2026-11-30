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

## Деплой на Render (бесплатно, без прокси)
1. В Render выберите **New → Web Service** и подключите репозиторий `ZorianThal/Project_Schedule`.
2. Настройки сервиса:
   - **Root Directory:** `-Vmpm`
   - **Runtime:** `Node`
   - **Build Command:** *(оставить пустым или `node -v`)*
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
3. В **Environment Variables** добавьте:
   - `BOT_TOKEN` — ваш токен от `@BotFather`
   *(переменную `TELEGRAM_API_BASE` добавлять не нужно — по умолчанию используется `https://api.telegram.org`)*
4. Чтобы сервис не засыпал через 15 минут простоя, добавьте пинг на `https://<ваш-сервис>.onrender.com/health` раз в 5–10 минут через **UptimeRobot** или **cron-job.org**.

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
