import { Array as Arr } from "effect"

export const total = (values: ReadonlyArray<number>) =>
  Arr.reduce(values, 0, (sum, value) => sum + value)
