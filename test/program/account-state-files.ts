// A made-up state directory for `tl account`'s tests (dogfood-40b2 ruling
// 1): each name holds bytes, a link, a FIFO, a regular file gone between
// its lstat and its open, or an entry whose lstat or read fails, and the
// listing itself may fail. Every lstat and every read
// is recorded by path, so a test sees that a link and a FIFO are judged
// and never read. Program's account reads it through `AccountStateFiles`.
import { Effect, Option } from "effect"
import { PathUnreadable } from "../../src/domain/worktree-errors.ts"
import type { AccountStateFiles } from "../../src/program/account-copies.ts"

/** The state directory of the made-up account. */
export const stateDir = "/state"

/** What one name in the made-up directory is. */
export type FakeEntry =
  | Uint8Array
  | "link"
  | "fifo"
  | "gone"
  | { readonly lstatFails: string }
  | { readonly readFails: string }

/** The made-up directory: each name and its entry. */
export type FakeDirectory = Readonly<Record<string, FakeEntry>>

/** The path of `name` in the made-up directory. */
export const inState = (name: string) => `${stateDir}/${name}`

/** The name of a path in the made-up directory. */
const nameOf = (path: string) => path.slice(stateDir.length + 1)

/**
 * The made-up state directory `entries`, its listing failing with
 * `listingFails` when given, and the paths it was asked to lstat and read.
 */
export const fakeStateFiles = (
  entries: FakeDirectory,
  listingFails?: string,
) => {
  const judged: Array<string> = []
  const reads: Array<string> = []
  const entryAt = (path: string) =>
    Option.getOrUndefined(Option.fromNullishOr(entries[nameOf(path)]))
  const files: AccountStateFiles = {
    listNames: (directory) =>
      listingFails === undefined
        ? Effect.succeed(Object.keys(entries))
        : Effect.fail(
            new PathUnreadable({ path: directory, reason: listingFails }),
          ),
    regularFileAt: (path) => {
      judged.push(path)
      const entry = entryAt(path)
      if (entry === undefined || entry === "link" || entry === "fifo")
        return Effect.succeed(false)
      if (entry === "gone") return Effect.succeed(true)
      return "lstatFails" in entry
        ? Effect.fail(new PathUnreadable({ path, reason: entry.lstatFails }))
        : Effect.succeed(true)
    },
    readRegularFile: (path) => {
      reads.push(path)
      const entry = entryAt(path)
      if (
        entry === undefined ||
        entry === "link" ||
        entry === "fifo" ||
        entry === "gone"
      )
        return Effect.succeed(Option.none())
      if ("readFails" in entry)
        return Effect.fail(
          new PathUnreadable({ path, reason: entry.readFails }),
        )
      return "lstatFails" in entry
        ? Effect.succeed(Option.none())
        : Effect.succeed(Option.some(entry))
    },
  }
  return { files, judged, reads }
}
