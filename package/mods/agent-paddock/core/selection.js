// Track the highlighted option by value so it survives list updates.

export const inList = (options, value) => options.some(([d]) => d === value);

/** Return the next value for arrow, Home or End keys. Other keys and empty lists return undefined. */
export function moveHighlight(options, accent, key) {
  const n = options.length;
  const i = options.findIndex(([d]) => d === accent);
  const next = {
    down: (i + 1) % n, up: i < 0 ? n - 1 : (i + n - 1) % n, home: 0, end: n - 1,
  }[key];
  return options[next]?.[0];
}
