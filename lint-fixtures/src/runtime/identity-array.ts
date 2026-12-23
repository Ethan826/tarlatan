export const ordinaryArray: ReadonlyArray<string> = []
export const returned = (): ReadonlyArray<string> => {
  return []
}
const accept = (items: ReadonlyArray<string>) => items
export const argument = accept([])
export const field = { items: [] }
export const branch = (flag: boolean) => flag ? ["value"] : []
