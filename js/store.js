// Saved courses, kept in this phone's browser storage. Every call copes with storage that is
// missing or blocked (a private tab), so the page still works without saving.

const KEY = "angnav.courses.v1";

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function read(storage) {
  const raw = storage.getItem(KEY);
  if (!raw) return [];
  const list = JSON.parse(raw);
  return Array.isArray(list) ? list : [];
}

export function listCourses(storage = defaultStorage()) {
  try {
    if (!storage) return [];
    return read(storage).sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

export function saveCourse(course, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    const list = read(storage).filter((c) => c.id !== course.id);
    list.push({ ...course, updated: Date.now() });
    storage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function deleteCourse(id, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    storage.setItem(KEY, JSON.stringify(read(storage).filter((c) => c.id !== id)));
    return true;
  } catch {
    return false;
  }
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
