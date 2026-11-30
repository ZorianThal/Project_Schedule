import assert from 'node:assert/strict';
import test from 'node:test';
import {
  escapeHtml,
  formatDaySchedule,
  formatIsoDate,
  formatRuDate,
  formatWeekSchedule,
  getCurrentYear,
  getMondayIso,
  getWeekSchedule,
  searchEntities,
} from '../src/scheduleApi.js';

test('date helpers format and compute Monday correctly', () => {
  const wed = new Date(2026, 11, 2); // 2026-12-02 (Wednesday)
  assert.equal(formatIsoDate(wed), '2026-12-02');
  assert.equal(formatRuDate('2026-12-02'), '02.12.2026');
  assert.equal(getMondayIso(wed), '2026-11-30');

  const sun = new Date(2026, 11, 6); // 2026-12-06 (Sunday)
  assert.equal(getMondayIso(sun), '2026-11-30');
});

test('formatDaySchedule escapes HTML and marks substitutions', () => {
  const sample = [
    {
      дата: '2026-11-30T00:00:00',
      день_недели: 'Понедельник',
      номерЗанятия: 1,
      начало: '09:00',
      конец: '10:20',
      дисциплина: 'C++ & <Algorithms>',
      преподаватель: 'Иванов И.И.',
      аудитория: '305',
      замена: true,
    },
  ];
  const out = formatDaySchedule(sample, '2026-11-30', '24-А-3-11', 'g');
  assert.match(out, /C\+\+ &amp; &lt;Algorithms&gt;/);
  assert.match(out, /\[ЗАМЕНА\]/);
  assert.match(out, /Иванов И\.И\. · ауд\. 305/);
});

test('formatWeekSchedule handles empty list', () => {
  const out = formatWeekSchedule([], '24-А-3-11', 'g');
  assert.match(out, /На эту неделю занятий нет/);
});

test('live API fetches year, group, teacher, and schedule', async () => {
  const year = await getCurrentYear();
  assert.match(year, /^\d{4}-\d{4}$/);

  const groups = await searchEntities('24-А-3-11', 'g');
  assert.ok(groups.length >= 1);
  assert.equal(groups[0].name, '24-А-3-11');

  const teachers = await searchEntities('Аббасова', 't');
  assert.ok(teachers.length >= 1);

  const lessons = await getWeekSchedule('g', groups[0].id, '2026-11-30');
  assert.ok(Array.isArray(lessons));
  assert.ok(lessons.length > 0);
});
