// Shared steps of the remove-tree tests: the time bound, a removal, a root with
// a sentinel, a planted tree and a failure's reason.
import { Schema } from "effect"
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  removeTreeWith,
  systemPython,
  type TreeRemoval,
  TreeRemovalFailed,
} from "../../src/runtime/remove-tree.ts"

/** Directories in a tree, each with {@link filesPerDirectory} files. */
const directoriesPerTree = 10

/** Files in each directory of a tree. */
const filesPerDirectory = 25

/** The bound on each test here, in milliseconds. */
export const testMillis = 120_000

export const removeTree = removeTreeWith(systemPython)

/** A fresh root holding a sentinel directory with one file that must survive.
 * */
export const rootWithSentinel = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-remove-`))
  mkdirSync(`${root}/sentinel`)
  writeFileSync(`${root}/sentinel/keep`, "keep")
  return root
}

/** A tree at `path` with many directories and files. */
export const plantTree = (path: string) => {
  mkdirSync(path)
  for (let directory = 0; directory < directoriesPerTree; directory += 1) {
    mkdirSync(`${path}/d${String(directory)}`)
    for (let file = 0; file < filesPerDirectory; file += 1)
      writeFileSync(`${path}/d${String(directory)}/f${String(file)}`, "x")
  }
  mkdirSync(`${path}/sub`)
}

/** The reason a failed removal gives, empty for any other outcome. */
export const failureReason = (removal: TreeRemoval): string =>
  Schema.is(TreeRemovalFailed)(removal) ? removal.reason : ""
