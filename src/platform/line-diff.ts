// Line-by-line comparison for Josh's side-by-side plan review: unchanged lines
// share a row; removed lines sit on the left and their replacements on the right.
export type DiffRow = {
  left: string | null;
  right: string | null;
  changed: boolean;
};

export function diffRows(before: string, after: string): DiffRow[] {
  const a = before.replace(/\r\n?/g, "\n").split("\n");
  const b = after.replace(/\r\n?/g, "\n").split("\n");
  const n = a.length,
    m = b.length;
  // Very large inputs fall back to showing everything as changed.
  if (n * m > 4_000_000)
    return pair(
      a.map((t) => ({ kind: "removed" as const, text: t })),
      b.map((t) => ({ kind: "added" as const, text: t })),
    );
  // Longest common subsequence table, filled from the end.
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  const rows: DiffRow[] = [];
  let removed: string[] = [],
    added: string[] = [];
  const flush = () => {
    rows.push(...pairChanges(removed, added));
    removed = [];
    added = [];
  };
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      flush();
      rows.push({ left: a[i], right: b[j], changed: false });
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1])
      removed.push(a[i++]);
    else added.push(b[j++]);
  }
  while (i < n) removed.push(a[i++]);
  while (j < m) added.push(b[j++]);
  flush();
  return rows;
}

function pairChanges(removed: string[], added: string[]): DiffRow[] {
  return Array.from(
    { length: Math.max(removed.length, added.length) },
    (_, k) => ({
      left: removed[k] ?? null,
      right: added[k] ?? null,
      changed: true,
    }),
  );
}

function pair(
  removed: { text: string }[],
  added: { text: string }[],
): DiffRow[] {
  return pairChanges(
    removed.map((r) => r.text),
    added.map((r) => r.text),
  );
}
