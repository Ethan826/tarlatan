// Must fail: a self call in tail position, which a stack-safe engine might
// not grow the stack for, is still recursion (rigor/no-unbounded-recursion,
// dogfood-49b2).
export const sumTo = (n: number, total: number): number => {
  if (n <= 0) {
    return total
  }
  return sumTo(n - 1, total + n)
}
