import { Array as Arr, Boolean, Number, String } from "effect"

export type Token = ""
export interface Keys {
  readonly "": string
}

export const empty = String.empty
export const namedArray = Arr.empty<string>()
export const ordinaryArray: ReadonlyArray<string> = ["value"]
export const zero = (count: number) => count === 0
export const template = (text: string) => `text: ${text}`
export const concatenate = (left: string, right: string) => left + right
export const marked = (flag: boolean) =>
  Boolean.match(flag, { onTrue: () => "*", onFalse: () => String.empty })
export const joined = (pieces: ReadonlyArray<string>) =>
  String.ReducerConcat.combineAll(pieces)
export const separated = (pieces: ReadonlyArray<string>) =>
  Arr.join(pieces, ", ")
export const total = (values: ReadonlyArray<number>) =>
  Number.ReducerSum.combineAll(values)
export const isEmpty = String.isEmpty
export const fallback = (text: string | undefined) => text ?? String.empty
