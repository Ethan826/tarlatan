import { TextEncoder } from "node:util"
import { RegularRead } from "../../src/runtime/worktree-entries.ts"

export const home = "/tmp/empty-git-home"

export const encoder = new TextEncoder()

/** An untracked regular file's reading. */
export const plain = (text: string) =>
  new RegularRead({ bytes: encoder.encode(text), executable: false })
