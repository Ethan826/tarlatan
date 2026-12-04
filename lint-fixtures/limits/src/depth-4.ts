// Must fail (limits/decision-depth): each declaration nests four decisions.
export const nestedIfs = (a: boolean, b: boolean, c: boolean) => {
  if (a) {
    if (b) {
      if (c) {
        if (a === b) {
          return 1
        }
      }
    }
  }
  return 0
}

// Ruling: an `else if` nests inside the else of the `if` before it.
export const elseIfChain = (n: number) => {
  if (n === 1) {
    return "one"
  } else if (n === 2) {
    return "two"
  } else if (n === 3) {
    return "three"
  } else if (n === 4) {
    return "four"
  }
  return "many"
}

// Ruling: a conditional in another's alternate nests the same way.
export const ternaryChain = (n: number) =>
  n === 1 ? "one" : n === 2 ? "two" : n === 3 ? "three" : n === 4 ? "4" : "-"

// Depth runs through callbacks: switch, if, conditional, conditional.
export const acrossCallback = (rows: ReadonlyArray<number>, on: boolean) => {
  switch (on) {
    case true:
      return rows.map((row) => {
        if (row > 0) {
          return row > 1 ? (row > 2 ? 3 : 2) : 1
        }
        return 0
      })
    default:
      return []
  }
}
