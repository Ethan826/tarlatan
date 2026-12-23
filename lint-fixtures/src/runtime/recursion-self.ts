// Must fail: a direct self call (rigor/no-unbounded-recursion, dogfood-49b2).
export const depth = (n: number): number => (n <= 0 ? 0 : 1 + depth(n - 1))
