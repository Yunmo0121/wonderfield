// Journal pages and the night in progress, kept on this device only.
// Storage can be missing or full (private windows, embedded previews), so
// every access is wrapped: the challenge always works, it just may not remember.

const PAGES = 'wf-tipping-journal';
const PROGRESS = 'wf-tipping-progress';

function load(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Finished journal pages, newest first. */
export const loadPages = () => load(PAGES, []);
export function addPage(page) {
  const pages = [page, ...loadPages()].slice(0, 30);
  save(PAGES, pages);
  return pages;
}

/** The session in progress: { seed, night, readings, log }. */
export const loadProgress = () => load(PROGRESS, null);
export const saveProgress = (p) => save(PROGRESS, p);
export const clearProgress = () => save(PROGRESS, null);
