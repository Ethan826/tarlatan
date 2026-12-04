// Must fail (limits/local-bindings): each declaration binds nine local
// names.
export const nineConsts = (seed: number) => {
  const a = seed + 1
  const b = a + 1
  const c = b + 1
  const d = c + 1
  const e = d + 1
  const f = e + 1
  const g = f + 1
  const h = g + 1
  const i = h + 1
  return i
}

// Ruling: a destructuring binds one name per identifier, so this is nine.
export const destructured = (pair: { left: number; right: number }) => {
  const { left, right } = pair
  const [first, ...rest] = [left, right]
  const a = first + 1
  const b = a + 1
  const c = b + 1
  const d = c + 1
  const e = d + 1
  return [e, rest]
}

// Bindings in nested functions count, and so does a nested function
// declaration: five here, three in the callback and `helper`.
export const nested = (rows: ReadonlyArray<number>) => {
  const a = 1
  const b = 2
  const c = 3
  const d = 4
  const e = 5
  function helper() {
    return a
  }
  return rows.map((row) => {
    const x = row + b
    const y = x + c
    const z = y + d + e
    return z + helper()
  })
}
