/**
 * In-memory singleton cache for static master data (tests, doctors, centers).
 * Lives for the browser session — reloaded only on hard-navigate or manual refresh.
 * Prevents redundant API calls when switching between pages.
 */

type AnyDoc = Record<string, unknown>;

interface Cache {
  tests: AnyDoc[] | null;
  doctors: AnyDoc[] | null;
  centers: AnyDoc[] | null;
  loadedAt: Record<string, number>;
}

const TTL_MS = 5 * 60 * 1000; // 5 minutes

const cache: Cache = {
  tests: null,
  doctors: null,
  centers: null,
  loadedAt: {},
};

function fresh(key: string): boolean {
  return !!(cache.loadedAt[key] && Date.now() - cache.loadedAt[key] < TTL_MS);
}

export async function getTests(): Promise<AnyDoc[]> {
  if (fresh('tests') && cache.tests) return cache.tests;
  const r = await fetch('/api/tests', { credentials: 'same-origin' });
  if (!r.ok) throw new Error('Failed to load tests');
  cache.tests = await r.json();
  cache.loadedAt['tests'] = Date.now();
  return cache.tests!;
}

export async function getDoctors(): Promise<AnyDoc[]> {
  if (fresh('doctors') && cache.doctors) return cache.doctors;
  const r = await fetch('/api/doctors', { credentials: 'same-origin' });
  if (!r.ok) throw new Error('Failed to load doctors');
  cache.doctors = await r.json();
  cache.loadedAt['doctors'] = Date.now();
  return cache.doctors!;
}

export async function getCenters(): Promise<AnyDoc[]> {
  if (fresh('centers') && cache.centers) return cache.centers;
  const r = await fetch('/api/centers', { credentials: 'same-origin' });
  if (!r.ok) throw new Error('Failed to load centers');
  cache.centers = await r.json();
  cache.loadedAt['centers'] = Date.now();
  return cache.centers!;
}

/** Call after Admin edits to bust the cache for a specific resource. */
export function invalidate(key: 'tests' | 'doctors' | 'centers') {
  cache[key] = null;
  delete cache.loadedAt[key];
}
