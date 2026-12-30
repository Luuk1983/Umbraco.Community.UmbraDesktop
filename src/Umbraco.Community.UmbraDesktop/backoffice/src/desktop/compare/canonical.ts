/**
 * A value in one fixed form, so two that mean the same compare equal. Pure.
 *
 * The server and the editors write the same value in different ways: an empty property as null or
 * not at all, a `$type` beside it, keys in another order. None of that is something somebody changed.
 * @param value The value.
 * @returns The value without empty parts and with its keys in order, or undefined when nothing is left.
 */
export function canonical(value: unknown): unknown {
  if (value === null || value === undefined || value === '') return undefined;
  if (Array.isArray(value)) return value.length ? value.map((item) => canonical(item) ?? null) : undefined;
  if (typeof value !== 'object') return value;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => key !== '$type')
    .map(([key, held]) => [key, canonical(held)] as const)
    .filter(([, held]) => held !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/**
 * Whether two values are the same once written the same way.
 * @param a One value.
 * @param b The other.
 * @returns True when they are.
 */
export function sameCanonical(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
