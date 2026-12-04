// Near miss: test modules are exempt from the budgets. This declaration
// spans 34 lines, nests four decisions, has ten counting arms and binds
// nine local names, and passes.
declare const act: (step: number) => number

export const overEveryBudget = (n: number, on: boolean) => {
  const a = n + 1
  const b = a + 1
  const c = b + 1
  const d = c + 1
  const e = d + 1
  const f = e + 1
  const g = f + 1
  const h = g + 1
  const i = h + 1
  if (on) {
    if (n > 1) {
      if (n > 2) {
        if (n > 3) {
          act(i)
        }
      }
    }
  }
  if (n === 1) { act(1) } else { act(2) }
  if (n === 3) { act(3) } else { act(4) }
  if (n === 5) { act(5) } else { act(6) }
  return [
    a,
    b,
    c,
    d,
    e,
    f,
    g,
    h,
    i,
  ]
}
