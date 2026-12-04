// Near miss: each declaration binds exactly eight local names, and passes.
// The top-level names (`eight`, `first`, `second`) are not local.
export const eight = (seed: number) => {
  const a = seed + 1
  const b = a + 1
  const c = b + 1
  const d = c + 1
  const e = d + 1
  const f = e + 1
  const g = f + 1
  const h = g + 1
  return h
}

export const first = () => {
  const a = 1
  const b = 2
  const c = 3
  const d = 4
  return a + b + c + d
}, second = () => {
  const a = 1
  const b = 2
  const c = 3
  const d = 4
  return a + b + c + d
}

// Parameters are not bindings.
export const parameters = (
  a: number, b: number, c: number, d: number, e: number,
  f: number, g: number, h: number, i: number,
) => a + b + c + d + e + f + g + h + i
