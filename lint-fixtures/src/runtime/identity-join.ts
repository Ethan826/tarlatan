import { Array as Arr } from "effect"

export const joined = (pieces: ReadonlyArray<string>) => Arr.join(pieces, "")
