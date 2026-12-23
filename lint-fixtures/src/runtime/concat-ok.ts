// The clean control of rigor/no-string-concatenation (dogfood-49d test
// fact 2): strings joined as the rule asks, and `+` and `+=` on numbers.
import { String } from "effect"

export const joined = (left: string, right: string) =>
  String.ReducerConcat.combineAll([left, right])
export const labeled = (text: string) => `text: ${text}`
export const sum = (left: number, right: number) => left + right
export const total = (start: number, step: number) => {
  start += step
  return start
}
