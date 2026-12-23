// Must fail: a mutual pair (rigor/no-unbounded-recursion, dogfood-49b2).
const isEven = (n: number): boolean => (n <= 0 ? true : isOdd(n - 1))

export const isOdd = (n: number): boolean => (n <= 0 ? false : isEven(n - 1))
