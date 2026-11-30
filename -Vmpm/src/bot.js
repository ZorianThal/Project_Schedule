import {
  escapeHtml,
  formatDaySchedule,
  formatIsoDate,
  formatWeekSchedule,
  getEntityById,
  getGroups,
  getMondayIso,
  getTeachers,
  getWeekSchedule,
  searchEntities,
} from './scheduleApi.js';
import { answerCallbackQuery, editMessageText, sendMessage } from './telegram.js';
import { getUser, updateUser } from './userStore.js';

const GROUPS_PER_PAGE = 16; // 2 columns x 8 rows
const TEACHERS_PER_PAGE = 10; // 1 column x 10 rows

function mainMenuKeyboard(user) {
  const rows = [
    [
      { text: 'Группы', callback_data: 'list:g:0' },
      { text: 'Преподаватели', callback_data: 'list:t:0' },
    ],
  ];
  if (user?.defaultKind && user?.defaultId) {
    rows.push([
      {
        text: `Моё расписание (${user.defaultName})`,
        callback_data: 'my',
      },
    ]);
  }
  return { inline_keyboard: rows };
}

function scheduleKeyboard(kind, id, activePeriod, isSaved) {
  const btn = (period, label) => ({
    text: activePeriod === period ? `[${label}]` : label,
    callback_data: `view:${kind}:${id}:${period}`,
  });

  const rows = [
    [btn('today', 'Сегодня'), btn('tomorrow', 'Завтра')],
    [btn('week', 'Эта неделя'), btn('nextweek', 'След. неделя')],
  ];

  if (!isSaved) {
    rows.push([{ text: 'Сохранить по умолчанию', callback_data: `save:${kind}:${id}` }]);
  }
  rows.push([
    { text: kind === 'g' ? 'Все группы' : 'Все преподаватели', callback_data: `list:${kind}:0` },
    { text: 'Меню', callback_data: 'menu' },
  ]);
  return { inline_keyboard: rows };
}

async function buildEntityListView(kind, page) {
  const items = kind === 'g' ? await getGroups() : await getTeachers();
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const perPage = kind === 'g' ? GROUPS_PER_PAGE : TEACHERS_PER_PAGE;
  const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
  const safePage = Math.max(0, Math.min(Number(page) || 0, totalPages - 1));
  const slice = sorted.slice(safePage * perPage, (safePage + 1) * perPage);

  const rows = [];
  if (kind === 'g') {
    for (let i = 0; i < slice.length; i += 2) {
      const pair = slice.slice(i, i + 2).map((item) => ({
        text: item.name,
        callback_data: `view:g:${item.id}:today`,
      }));
      rows.push(pair);
    }
  } else {
    for (const item of slice) {
      rows.push([
        {
          text: item.name,
          callback_data: `view:t:${item.id}:today`,
        },
      ]);
    }
  }

  const navRow = [];
  if (safePage > 0) {
    navRow.push({ text: 'Назад', callback_data: `list:${kind}:${safePage - 1}` });
  }
  navRow.push({ text: `${safePage + 1} / ${totalPages}`, callback_data: 'noop' });
  if (safePage < totalPages - 1) {
    navRow.push({ text: 'Вперёд', callback_data: `list:${kind}:${safePage + 1}` });
  }
  rows.push(navRow);
  rows.push([{ text: 'В меню', callback_data: 'menu' }]);

  const title =
    kind === 'g'
      ? `Выберите группу (стр. ${safePage + 1} из ${totalPages}, всего ${sorted.length}):`
      : `Выберите преподавателя (стр. ${safePage + 1} из ${totalPages}, всего ${sorted.length}):`;

  return {
    text: `${title}\n<i>Или используйте /rasp запрос</i>`,
    keyboard: { inline_keyboard: rows },
  };
}

async function renderSchedule(kind, id, period, chatId) {
  const entity = await getEntityById(kind, id);
  const title = entity?.name || `${kind === 'g' ? 'Группа' : 'Преподаватель'} #${id}`;
  const now = new Date();

  let text;
  if (period === 'today' || period === 'tomorrow') {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'tomorrow') target.setDate(target.getDate() + 1);
    const iso = formatIsoDate(target);
    const sdate = getMondayIso(target);
    const lessons = await getWeekSchedule(kind, id, sdate);
    text = formatDaySchedule(lessons, iso, title, kind);
  } else {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'nextweek') target.setDate(target.getDate() + 7);
    const sdate = getMondayIso(target);
    const lessons = await getWeekSchedule(kind, id, sdate);
    text = formatWeekSchedule(lessons, title, kind);
  }

  const user = getUser(chatId);
  const isSaved =
    user.defaultKind === kind && String(user.defaultId) === String(id);
  const keyboard = scheduleKeyboard(kind, id, period, isSaved);
  return { text, keyboard, title };
}

function parseCommand(text) {
  const firstSpace = text.search(/\s/);
  const rawCmd = firstSpace === -1 ? text : text.slice(0, firstSpace);
  const cmd = rawCmd.split('@')[0].toLowerCase();
  const arg = firstSpace === -1 ? '' : text.slice(firstSpace).trim();
  return { cmd, arg };
}

async function runSearch(chatId, query, mode = 'all') {
  const matches = await searchEntities(query, mode, 8);

  if (matches.length === 0) {
    await sendMessage(
      chatId,
      `По запросу «<b>${escapeHtml(query)}</b>» ничего не найдено. Выберите из списка кнопками ниже или уточните запрос:`,
      mainMenuKeyboard(getUser(chatId))
    );
    return;
  }

  if (matches.length === 1) {
    const m = matches[0];
    const view = await renderSchedule(m.kind, m.id, 'today', chatId);
    await sendMessage(chatId, view.text, view.keyboard);
    return;
  }

  const keyboard = {
    inline_keyboard: matches.map((m) => [
      {
        text: `${m.kind === 'g' ? 'Группа:' : 'Преп.:'} ${m.name}`,
        callback_data: `view:${m.kind}:${m.id}:today`,
      },
    ]),
  };
  await sendMessage(
    chatId,
    `Найдено несколько вариантов по запросу «<b>${escapeHtml(query)}</b>». Выберите нужный:`,
    keyboard
  );
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const rawText = (msg.text || '').trim();
  if (!rawText) return;

  const user = getUser(chatId);

  if (rawText.startsWith('/')) {
    const { cmd, arg } = parseCommand(rawText);

    if (cmd === '/start' || cmd === '/help') {
      updateUser(chatId, { mode: 'all' });
      await sendMessage(
        chatId,
        '<b>Бот расписания</b>\n\nВыберите группу или преподавателя из списка кнопками ниже, либо отправьте <code>/rasp название</code> (например, <code>/rasp 24-А-3-11</code>).',
        mainMenuKeyboard(user)
      );
      return;
    }

    if (cmd === '/my') {
      if (user.defaultKind && user.defaultId) {
        const view = await renderSchedule(user.defaultKind, user.defaultId, 'today', chatId);
        await sendMessage(chatId, view.text, view.keyboard);
      } else {
        await sendMessage(
          chatId,
          'У вас ещё не сохранена группа или преподаватель. Выберите из списка и нажмите «Сохранить по умолчанию».',
          mainMenuKeyboard(user)
        );
      }
      return;
    }

    if (cmd === '/groups') {
      const listView = await buildEntityListView('g', 0);
      await sendMessage(chatId, listView.text, listView.keyboard);
      return;
    }

    if (cmd === '/teachers') {
      const listView = await buildEntityListView('t', 0);
      await sendMessage(chatId, listView.text, listView.keyboard);
      return;
    }

    if (cmd === '/rasp' || cmd === '/r') {
      if (!arg) {
        await sendMessage(
          chatId,
          'Укажите группу или фамилию после команды, например: <code>/rasp 24-А-3-11</code>',
          mainMenuKeyboard(user)
        );
        return;
      }
      await runSearch(chatId, arg, 'all');
      return;
    }

    return;
  }

  // Strip @bot_username mentions in group chats
  const cleaned = rawText.replace(/@[a-zA-Z0-9_]+/g, '').trim();
  if (!cleaned) return;

  await runSearch(chatId, cleaned, user.mode || 'all');
}

async function handleCallback(cq) {
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  const data = cq.data || '';
  if (!chatId || !messageId) {
    await answerCallbackQuery(cq.id);
    return;
  }

  try {
    if (data === 'noop') {
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data === 'menu') {
      const user = updateUser(chatId, { mode: 'all' });
      await editMessageText(
        chatId,
        messageId,
        'Выберите группу или преподавателя из списка, либо отправьте <code>/rasp запрос</code>:',
        mainMenuKeyboard(user)
      );
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data.startsWith('list:')) {
      const [, kind, page] = data.split(':');
      const listView = await buildEntityListView(kind, page);
      await editMessageText(chatId, messageId, listView.text, listView.keyboard);
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data === 'my') {
      const user = getUser(chatId);
      if (!user.defaultKind || !user.defaultId) {
        await answerCallbackQuery(cq.id, 'Сначала выберите и сохраните группу или преподавателя');
        return;
      }
      const view = await renderSchedule(user.defaultKind, user.defaultId, 'today', chatId);
      await editMessageText(chatId, messageId, view.text, view.keyboard);
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data.startsWith('view:')) {
      const [, kind, id, period] = data.split(':');
      const view = await renderSchedule(kind, id, period, chatId);
      await editMessageText(chatId, messageId, view.text, view.keyboard);
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data.startsWith('save:')) {
      const [, kind, id] = data.split(':');
      const entity = await getEntityById(kind, id);
      const name = entity?.name || id;
      updateUser(chatId, {
        defaultKind: kind,
        defaultId: id,
        defaultName: name,
      });
      const view = await renderSchedule(kind, id, 'today', chatId);
      await editMessageText(chatId, messageId, view.text, view.keyboard);
      await answerCallbackQuery(cq.id, `Сохранено: ${name}`);
      return;
    }

    await answerCallbackQuery(cq.id);
  } catch (err) {
    if (String(err.message).includes('message is not modified')) {
      await answerCallbackQuery(cq.id);
      return;
    }
    throw err;
  }
}

export async function processUpdate(update) {
  try {
    if (update.message) {
      await handleMessage(update.message);
    } else if (update.callback_query) {
      await handleCallback(update.callback_query);
    }
  } catch (err) {
    console.error('Update error:', err.message);
    const chatId = update.message?.chat?.id || update.callback_query?.message?.chat?.id;
    if (chatId) {
      await sendMessage(
        chatId,
        'Не удалось получить расписание. Попробуйте позже.'
      ).catch(() => {});
    }
    if (update.callback_query?.id) {
      await answerCallbackQuery(update.callback_query.id).catch(() => {});
    }
  }
}
