// rigor/no-string-concatenation (dogfood-49d test fact 1): one report per
// line, each where only the operand its name gives is string-like.
export enum Mark {
  Star = "*",
}
export const leftOnly = (text: string, n: number) => text + n
export const rightOnly = (n: number, text: string) => n + text
export const literals = () => "a" + "b"
export const template = (n: number) => `count ` + n
export const member = (n: number) => Mark.Star + n
export const union = (value: string | number, n: number) => value + n
export const branded = (value: string & { readonly b: true }, n: number) =>
  value + n
export const bound = <T extends string>(value: T, n: number) => value + n
export const concatenate = (left: string, right: string) => left + right
export const appended = (text: string, n: number) => {
  text += n
  return text
}
