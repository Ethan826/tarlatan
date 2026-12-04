// Shared values of the `task review` observation tests: a home and a plain
// entry.
// Split from task-review-observation.test.ts; its full header is in
// task-review-head-moved.test.ts.
import { TextEncoder } from "node:util"
import { RegularRead } from "../../src/runtime/worktree-entries.ts"

export const home = "/tmp/empty-git-home"

const encoder = new TextEncoder()

/** An untracked regular file's reading. */
export const plain = (text: string) =>
  new RegularRead({ bytes: encoder.encode(text), executable: false })
