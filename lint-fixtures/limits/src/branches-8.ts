// Near miss: each declaration has at most eight arms that do something.
declare const act: (step: number) => number
declare const fallback: number

export const eightArms = (n: number) => {
  if (n === 1) { act(1) } else { act(2) }
  if (n === 3) { act(3) } else { act(4) }
  if (n === 5) { act(5) } else { act(6) }
  if (n === 7) { act(7) }
  return n === 8 ? act(8) : 0
}

// A lookup table of twelve arms whose bodies are bare literals or names, in
// each statement form: a return, an expression statement, a block, an
// empty case that falls through.
export const lookupTable = (key: string) => {
  switch (key) {
    case "a": return 1
    case "b": return "two"
    case "c": return true
    case "d": return null
    case "e": return fallback
    case "f": { return 6 }
    case "g":
    case "h": return 8
    case "i": { fallback }
    // falls through
    case "j": key
    // falls through
    case "k": return undefined
    default: return 0
  }
}

// Conditional arms that are bare literals or names count nothing.
export const lookupConditionals = (on: boolean) => [
  on ? 1 : 0, on ? "yes" : "no", on ? fallback : undefined, on ? null : true,
  on ? 5 : 6, on ? 7 : 8, on ? 9 : 10, on ? 11 : 12, on ? 13 : 14,
]

// The same table with one arm calling a function: that arm and seven if
// arms make eight.
export const tableWithCall = (key: string) => {
  if (key === "") { act(1) } else { act(2) }
  if (key === " ") { act(3) } else { act(4) }
  if (key === "-") { act(5) } else { act(6) }
  if (key === "+") { act(7) }
  switch (key) {
    case "a": return 1
    case "b": return 2
    case "c": return 3
    case "d": return 4
    case "e": return 5
    case "f": return 6
    case "g": return 7
    case "h": return 8
    case "i": return 9
    case "j": return act(10)
    default: return 0
  }
}
