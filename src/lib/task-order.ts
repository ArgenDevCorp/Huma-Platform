export function reorderTask<T extends { id: number }>(
  steps: T[],
  source: number,
  target: number,
): T[] {
  const from = steps.findIndex((s) => s.id === source);
  const to = steps.findIndex((s) => s.id === target);
  if (from < 0 || to < 0 || from === to) return steps;
  const result = [...steps];
  const [item] = result.splice(from, 1);
  if (!item) return steps;
  result.splice(to, 0, item);
  return result;
}
