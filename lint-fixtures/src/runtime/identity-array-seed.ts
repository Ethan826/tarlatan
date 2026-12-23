import { Array as Arr } from "effect"

const append = (items: Array<string>, item: string) => [...items, item]
const xs: ReadonlyArray<string> = ["value"]

export const native = xs.reduce(append, [])
export const dataFirst = Arr.reduce(xs, [], append)
export const dataLast = Arr.reduce([], append)(xs)
