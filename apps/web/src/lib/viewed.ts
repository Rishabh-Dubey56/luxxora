const STORE = 'luxora.viewed';

/** The saved list as text, which stays the same value until it changes. */
export function storedViews(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    // Private windows may refuse storage.
    return null;
  }
}

/** Products this browser looked at, newest first. A convenience only, so it stays on the device. */
export function idsIn(stored: string | null): string[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)).slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function rememberViewed(id: string) {
  try {
    localStorage.setItem(STORE, JSON.stringify([id, ...idsIn(storedViews()).filter((x) => x !== id)].slice(0, 12)));
  } catch {
    // Private windows may refuse storage.
  }
}
