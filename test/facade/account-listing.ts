// The listing `tl account`'s read-only tests compare before and after a
// run (dogfood-40b1 ruling 5): a directory and every directory under it,
// each with its entries' modification times and files' bytes
// (state-snapshot.ts), so a new object, pack or ref shows. Split from
// account-read-only.test.ts so the git-environment tests share it (review
// mxmmlu4z-2f4wyc F1, F2).
import { readdirSync, statSync } from "node:fs"
import { filesOf } from "./state-snapshot.ts"

/** Whether `path` is a directory. */
const isDirectory = (path: string) =>
  statSync(path, { bigint: false }).isDirectory()

/** Every entry under `dir`, each directory's listing in turn. */
export const treeListing = (dir: string): ReadonlyArray<unknown> => [
  dir,
  filesOf(dir),
  ...readdirSync(dir)
    .sort()
    .map((name) => `${dir}/${name}`)
    .filter(isDirectory)
    .map(treeListing),
]
