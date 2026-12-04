// Near miss: each declaration nests exactly three decisions, and passes.
export const nestedIfs = (a: boolean, b: boolean, c: boolean) => {
  if (a) {
    if (b) {
      if (c) {
        return 1
      }
    }
  }
  return 0
}

export const elseIfChain = (n: number) => {
  if (n === 1) {
    return "one"
  } else if (n === 2) {
    return "two"
  } else if (n === 3) {
    return "three"
  }
  return "many"
}

export const ternaryChain = (n: number) =>
  n === 1 ? "one" : n === 2 ? "two" : n === 3 ? "three" : "many"

export const acrossCallback = (rows: ReadonlyArray<number>, on: boolean) => {
  switch (on) {
    case true:
      return rows.map((row) => (row > 0 ? (row > 1 ? 2 : 1) : 0))
    default:
      return []
  }
}

// Sibling decisions do not nest: three side by side are depth 1.
export const siblings = (a: boolean, b: boolean, c: boolean) =>
  [a ? 1 : 0, b ? 1 : 0, c ? 1 : 0]
