import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const STORE_PATH = resolve(process.cwd(), 'data', 'users.json');
let users = {};
let saveTimer = null;

export function loadUserStore() {
  if (!existsSync(STORE_PATH)) {
    users = {};
    return;
  }
  try {
    users = JSON.parse(readFileSync(STORE_PATH, 'utf8')) || {};
  } catch {
    users = {};
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    mkdirSync(dirname(STORE_PATH), { recursive: true });
    writeFileSync(STORE_PATH, JSON.stringify(users, null, 2), 'utf8');
  }, 300);
}

export function getUser(chatId) {
  return users[String(chatId)] || { mode: 'all' };
}

export function updateUser(chatId, patch) {
  const key = String(chatId);
  users[key] = { ...getUser(chatId), ...patch };
  scheduleSave();
  return users[key];
}

export function flushUserStore() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  mkdirSync(dirname(STORE_PATH), { recursive: true });
  writeFileSync(STORE_PATH, JSON.stringify(users, null, 2), 'utf8');
}
