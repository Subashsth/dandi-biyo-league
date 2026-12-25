const KEY = 'dandi-biyo-league';

export interface Save {
  best: Record<string, number>;
  muted: boolean;
  fast?: boolean; // lighter graphics; unset means decide from the device
}

/** Storage can be blocked (private mode, some iframes), so every access is guarded. */
export function load(): Save {
  const empty: Save = { best: {}, muted: false };
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save> | null;
    // Keep only sensible values, in case the saved data is old or damaged.
    const best = Object.entries(data?.best ?? {}).filter(([, v]) => Number.isInteger(v) && v >= 0);
    return { best: Object.fromEntries(best), muted: data?.muted === true, ...(typeof data?.fast === 'boolean' ? { fast: data.fast } : {}) };
  } catch {
    return empty;
  }
}

export function save(data: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // The game still works without saved progress.
  }
}
