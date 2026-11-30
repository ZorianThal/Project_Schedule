import {
  escapeHtml,
  formatDaySchedule,
  formatIsoDate,
  formatWeekSchedule,
  getEntityById,
  getMondayIso,
  getWeekSchedule,
  searchEntities,
} from './scheduleApi.js';
import { answerCallbackQuery, editMessageText, sendMessage } from './telegram.js';
import { getUser, updateUser } from './userStore.js';

function mainMenuKeyboard(user) {
  const rows = [
    [
      { text: '🎓 По группе', callback_data: 'mode:g' },
      { text: '👨‍🏫 По преподавателю', callback_data: 'mode:t' },
    ],
  ];
  if (user?.defaultKind && user?.defaultId) {
    rows.push([
      {
        text: `📌 Моё расписание (${user.defaultName})`,
        callback_data: 'my',
      },
    ]);
  }
  return { inline_keyboard: rows };
}

function scheduleKeyboard(kind, id, activePeriod, isSaved) {
  const btn = (period, label) => ({
    text: activePeriod === period ? `• ${label} •` : label,
    callback_data: `view:${kind}:${id}:${period}`,
  });

  const rows = [
    [btn('today', 'Сегодня'), btn('tomorrow', 'Завтра')],
    [btn('week', 'Эта неделя'), btn('nextweek', 'След. неделя')],
  ];

  if (!isSaved) {
    rows.push([{ text: '⭐ Сохранить по умолчанию', callback_data: `save:${kind}:${id}` }]);
  }
  rows.push([{ text: '🔍 Новый поиск', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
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

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  if (!text) return;

  const user = getUser(chatId);

  if (text === '/start' || text === '/help') {
    updateUser(chatId, { mode: 'all' });
    await sendMessage(
      chatId,
      '👋 <b>Бот расписания</b>\n\nОтправьте название группы (например, <code>24-А-3-11</code>) или фамилию преподавателя, чтобы получить расписание.\n\nТакже можете выбрать режим поиска кнопками ниже:',
      mainMenuKeyboard(user)
    );
    return;
  }

  if (text === '/my') {
    if (user.defaultKind && user.defaultId) {
      const view = await renderSchedule(user.defaultKind, user.defaultId, 'today', chatId);
      await sendMessage(chatId, view.text, view.keyboard);
    } else {
      await sendMessage(
        chatId,
        'У вас ещё не сохранена группа или преподаватель. Найдите их через поиск и нажмите «⭐ Сохранить по умолчанию».',
        mainMenuKeyboard(user)
      );
    }
    return;
  }

  const mode = user.mode || 'all';
  const matches = await searchEntities(text, mode, 8);

  if (matches.length === 0) {
    await sendMessage(
      chatId,
      `По запросу «<b>${escapeHtml(text)}</b>» ничего не найдено. Попробуйте ввести часть названия группы или фамилию преподавателя.`,
      mainMenuKeyboard(user)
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
        text: `${m.kind === 'g' ? '🎓' : '👨‍🏫'} ${m.name}`,
        callback_data: `view:${m.kind}:${m.id}:today`,
      },
    ]),
  };
  await sendMessage(
    chatId,
    `Найдено несколько вариантов по запросу «<b>${escapeHtml(text)}</b>». Выберите нужный:`,
    keyboard
  );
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
    if (data === 'menu') {
      const user = updateUser(chatId, { mode: 'all' });
      await editMessageText(
        chatId,
        messageId,
        'Отправьте название группы или фамилию преподавателя, либо выберите режим:',
        mainMenuKeyboard(user)
      );
      await answerCallbackQuery(cq.id);
      return;
    }

    if (data === 'mode:g' || data === 'mode:t') {
      const mode = data.split(':')[1];
      updateUser(chatId, { mode });
      const prompt =
        mode === 'g'
          ? '🎓 Введите название группы (например, <code>24-А-3-11</code>):'
          : '👨‍🏫 Введите фамилию преподавателя:';
      await editMessageText(chatId, messageId, prompt, {
        inline_keyboard: [[{ text: '← Назад', callback_data: 'menu' }]],
      });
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
    // Ignore "message is not modified" errors on repeated clicks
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
        '⚠️ Не удалось получить расписание. Попробуйте позже.'
      ).catch(() => {});
    }
    if (update.callback_query?.id) {
      await answerCallbackQuery(update.callback_query.id).catch(() => {});
    }
  }
}
