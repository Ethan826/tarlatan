// Must fail (limits/branches): each declaration has nine arms that do
// something.
declare const act: (step: number) => number

export const nineArms = (n: number) => {
  if (n === 1) { act(1) } else { act(2) }
  if (n === 3) { act(3) } else { act(4) }
  if (n === 5) { act(5) } else { act(6) }
  if (n === 7) { act(7) } else { act(8) }
  return n === 9 ? act(9) : 0
}

// A lookup table whose bodies are literals counts nothing, except the one
// arm that calls a function: eight if arms and that arm make nine.
export const tableWithCall = (key: string) => {
  if (key === "") { act(1) } else { act(2) }
  if (key === " ") { act(3) } else { act(4) }
  if (key === "-") { act(5) } else { act(6) }
  if (key === "+") { act(7) } else { act(8) }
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

// Ruling: an `else if` is an else arm that does something, and the inner
// if's arms count again: the chain has four arms (act(1), the else that
// holds the second if, act(2), act(3)), and five more follow.
export const elseIfArms = (n: number) => {
  if (n === 1) {
    act(1)
  } else if (n === 2) {
    act(2)
  } else {
    act(3)
  }
  if (n === 4) { act(4) } else { act(5) }
  if (n === 6) { act(6) } else { act(7) }
  return n > 8 ? act(8) : 0
}
