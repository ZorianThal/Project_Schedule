import { config } from './config.js';

const cache = {
  year: { value: null, expiresAt: 0 },
  groups: { value: null, expiresAt: 0 },
  teachers: { value: null, expiresAt: 0 },
  schedules: new Map(), // key -> { value, expiresAt }
};

async function fetchJson(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(config.requestTimeoutMs),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Schedule API HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

export async function getCurrentYear() {
  if (config.academicYear) return config.academicYear;

  const now = Date.now();
  if (cache.year.value && cache.year.expiresAt > now) {
    return cache.year.value;
  }

  const json = await fetchJson(`${config.scheduleApiBase}/Rasp/ListYears`);
  const years = json?.data?.years;
  if (!Array.isArray(years) || years.length === 0) {
    throw new Error('Could not determine academic year from ListYears');
  }

  const latest = years[years.length - 1];
  cache.year = { value: latest, expiresAt: now + config.listCacheTtlMs };
  return latest;
}

export async function getGroups() {
  const now = Date.now();
  if (cache.groups.value && cache.groups.expiresAt > now) {
    return cache.groups.value;
  }

  const year = await getCurrentYear();
  const json = await fetchJson(
    `${config.scheduleApiBase}/raspGrouplist?year=${encodeURIComponent(year)}`
  );
  const items = Array.isArray(json?.data) ? json.data : [];
  const normalized = items.map((g) => ({
    id: g.id,
    name: g.name,
    facul: g.facul || '',
    kurs: g.kurs ?? null,
  }));

  cache.groups = { value: normalized, expiresAt: now + config.listCacheTtlMs };
  return normalized;
}

export async function getTeachers() {
  const now = Date.now();
  if (cache.teachers.value && cache.teachers.expiresAt > now) {
    return cache.teachers.value;
  }

  const year = await getCurrentYear();
  const json = await fetchJson(
    `${config.scheduleApiBase}/raspTeacherlist?year=${encodeURIComponent(year)}`
  );
  const items = Array.isArray(json?.data) ? json.data : [];
  const normalized = items.map((t) => ({
    id: t.id,
    name: t.name,
    kaf: t.kaf || '',
  }));

  cache.teachers = { value: normalized, expiresAt: now + config.listCacheTtlMs };
  return normalized;
}

export async function searchEntities(query, kind = 'all', limit = 8) {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const results = [];
  if (kind === 'all' || kind === 'g') {
    const groups = await getGroups();
    for (const g of groups) {
      if (g.name.toLowerCase().includes(q)) {
        results.push({ kind: 'g', id: g.id, name: g.name });
      }
    }
  }
  if (kind === 'all' || kind === 't') {
    const teachers = await getTeachers();
    for (const t of teachers) {
      if (t.name.toLowerCase().includes(q)) {
        results.push({ kind: 't', id: t.id, name: t.name });
      }
    }
  }

  // Exact matches first, then prefix matches, then alphabetical
  results.sort((a, b) => {
    const al = a.name.toLowerCase();
    const bl = b.name.toLowerCase();
    const aExact = al === q ? 0 : al.startsWith(q) ? 1 : 2;
    const bExact = bl === q ? 0 : bl.startsWith(q) ? 1 : 2;
    if (aExact !== bExact) return aExact - bExact;
    return al.localeCompare(bl, 'ru');
  });

  return results.slice(0, limit);
}

export async function getEntityById(kind, id) {
  const list = kind === 'g' ? await getGroups() : await getTeachers();
  return list.find((item) => String(item.id) === String(id)) || null;
}

export async function getWeekSchedule(kind, id, sdate) {
  const key = `${kind}:${id}:${sdate}`;
  const now = Date.now();
  const cached = cache.schedules.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const param = kind === 'g' ? 'idGroup' : 'idTeacher';
  const url = `${config.scheduleApiBase}/Rasp?${param}=${encodeURIComponent(id)}&sdate=${encodeURIComponent(sdate)}`;
  const json = await fetchJson(url);
  const rasp = Array.isArray(json?.data?.rasp) ? json.data.rasp : [];

  cache.schedules.set(key, {
    value: rasp,
    expiresAt: now + config.scheduleCacheTtlMs,
  });

  // Prevent unbounded cache growth
  if (cache.schedules.size > 500) {
    const firstKey = cache.schedules.keys().next().value;
    cache.schedules.delete(firstKey);
  }

  return rasp;
}

export function formatIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatRuDate(isoDate) {
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

export function getMondayIso(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatIsoDate(d);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatLessonLine(lesson, kind) {
  const num = lesson.номерЗанятия ? `${lesson.номерЗанятия}. ` : '';
  const time = `${escapeHtml(lesson.начало)}–${escapeHtml(lesson.конец)}`;
  const subject = escapeHtml(lesson.дисциплина || 'Без названия');
  const room = lesson.аудитория ? `ауд. ${escapeHtml(lesson.аудитория)}` : '';
  const who =
    kind === 'g'
      ? escapeHtml(lesson.преподаватель || lesson.фиоПреподавателя || '')
      : escapeHtml(lesson.группа || '');
  const sub = lesson.номерПодгруппы ? ` (подгр. ${lesson.номерПодгруппы})` : '';
  const repl = lesson.замена ? ' <b>[ЗАМЕНА]</b>' : '';

  const details = [who, room].filter(Boolean).join(' · ');
  return `${num}<b>${time}</b> — ${subject}${sub}${repl}${details ? `\n   <i>${details}</i>` : ''}`;
}

export function formatDaySchedule(lessons, isoDate, title, kind) {
  const dayLessons = lessons
    .filter((l) => (l.дата || '').startsWith(isoDate))
    .sort((a, b) => (a.начало || '').localeCompare(b.начало || ''));

  const header = `📅 <b>${escapeHtml(title)}</b> — ${formatRuDate(isoDate)}`;
  if (dayLessons.length === 0) {
    return `${header}\n\nЗанятий нет.`;
  }

  const weekday = dayLessons[0].день_недели || '';
  const lines = dayLessons.map((l) => formatLessonLine(l, kind));
  return `${header}${weekday ? ` (${escapeHtml(weekday)})` : ''}\n\n${lines.join('\n\n')}`;
}

export function formatWeekSchedule(lessons, title, kind) {
  const header = `🗓 <b>${escapeHtml(title)}</b> — расписание на неделю`;
  if (lessons.length === 0) {
    return `${header}\n\nНа эту неделю занятий нет.`;
  }

  const byDate = new Map();
  for (const l of lessons) {
    const dateKey = (l.дата || '').slice(0, 10);
    if (!dateKey) continue;
    if (!byDate.has(dateKey)) byDate.set(dateKey, []);
    byDate.get(dateKey).push(l);
  }

  const sortedDates = [...byDate.keys()].sort();
  const blocks = sortedDates.map((dateKey) => {
    const dayLessons = byDate
      .get(dateKey)
      .sort((a, b) => (a.начало || '').localeCompare(b.начало || ''));
    const weekday = dayLessons[0]?.день_недели || '';
    const dayTitle = `<b>${formatRuDate(dateKey)}${weekday ? ` (${escapeHtml(weekday)})` : ''}</b>`;
    const lines = dayLessons.map((l) => formatLessonLine(l, kind));
    return `${dayTitle}\n${lines.join('\n')}`;
  });

  const full = `${header}\n\n${blocks.join('\n\n')}`;
  // Telegram message limit is 4096 characters
  if (full.length <= 4000) return full;
  return `${full.slice(0, 3950)}\n\n…<i>обрезано из-за лимита Telegram</i>`;
}
