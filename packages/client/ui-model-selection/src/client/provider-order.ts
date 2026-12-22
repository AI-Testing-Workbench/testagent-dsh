/** Shared provider display order for the composer and command model pickers. */

// test-workbench_change start
/** Display priority of built-in providers; other providers keep their relative order after them. */
const PROVIDER_PRIORITY: Readonly<Record<string, number>> = {
  'test-llm': 0,
  'deepseek-account': 1,
  'deepseek-official': 2,
}
// test-workbench_change end

/**
 * Put TestLLM, the account, and official providers first, preserving every other relative order.
 * @param groups - Provider groups in catalog order.
 * @returns a sorted copy; model order within each group is unchanged.
 */
export function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {
  // test-workbench_change start
  return groups.toSorted((left, right) =>
    (PROVIDER_PRIORITY[left.id] ?? 3) - (PROVIDER_PRIORITY[right.id] ?? 3))
  // test-workbench_change end
}
