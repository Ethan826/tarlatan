// A made-up state directory for the tests of the finding ledger in `status`
// and `next` (dogfood-54): each name holds bytes, a link to bytes, a FIFO,
// a regular file gone between its lstat and its open, an entry whose read
// fails, one whose first read alone fails, or a file whose bytes change
// after its first read. It answers both
// the reads `tl account` makes (names, lstat, regular files read without
// following a link) and status's own (`read` and `readIfPresent`, which
// follow a link, and lstat's answer for a findings file), and keeps every
// listing and every read of each, by path.
import { Effect, Option, Predicate } from "effect"
import { PathUnreadable } from "../../src/domain/worktree-errors.ts"
import type { AccountStateFiles } from "../../src/program/account-copies.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { stateDir } from "./account-state-files.ts"

/** What one name in the made-up directory is. */
export type StatusEntry =
  | Uint8Array
  | "fifo"
  | "gone"
  | { readonly link: Uint8Array }
  | { readonly readFails: string }
  | { readonly failsOnce: { reason: string; bytes: Uint8Array } }
  | { readonly changing: readonly [Uint8Array, Uint8Array] }

/** The made-up directory: each name and its entry. */
export type StatusDirectory = Readonly<Record<string, StatusEntry>>

/** Every listing and read the made-up directory answered, in order. */
export interface DirectoryTrace {
  readonly listed: Array<string>
  readonly reads: Array<string>
}

/** The made-up directory's reads, both kinds, and its trace. */
export interface StatusFiles {
  readonly files: AccountStateFiles
  readonly stateFiles: StatusContext["capabilities"]["stateFiles"]
  readonly present: (path: string) => Effect.Effect<boolean>
  readonly trace: DirectoryTrace
}

/** The name of a path in the made-up directory. */
const nameOf = (path: string) =>
  path.startsWith(`${stateDir}/`) ? path.slice(stateDir.length + 1) : path

/**
 * The made-up directory `entries`, its listing failing with
 * `listingFails` when given (see the module comment).
 */
export const statusFiles = (
  entries: StatusDirectory,
  listingFails?: string,
): StatusFiles => {
  const trace: DirectoryTrace = { listed: [], reads: [] }
  const readCounts = new Map<string, number>()
  const entryAt = (path: string): StatusEntry | undefined =>
    entries[nameOf(path)]
  /** The bytes a read of `path` finds, counting the read. */
  const bytesOf = (path: string, how: string): Uint8Array | undefined => {
    trace.reads.push(`${how} ${path}`)
    const entry = entryAt(path)
    if (entry === undefined || entry === "fifo" || entry === "gone") return
    if (Predicate.isUint8Array(entry)) return entry
    if ("changing" in entry) {
      const count = readCounts.get(path) ?? 0
      readCounts.set(path, count + 1)
      return count === 0 ? entry.changing[0] : entry.changing[1]
    }
    if ("link" in entry)
      return how === "readRegularFile" ? undefined : entry.link
    if ("failsOnce" in entry) return entry.failsOnce.bytes
    return undefined
  }
  /** Why a read of `path` fails, counting a read of `failsOnce`. */
  const failureOf = (path: string): string | undefined => {
    const entry = entryAt(path)
    if (typeof entry !== "object") return undefined
    if ("readFails" in entry) return entry.readFails
    if (!("failsOnce" in entry)) return undefined
    const count = readCounts.get(path) ?? 0
    readCounts.set(path, count + 1)
    return count === 0 ? entry.failsOnce.reason : undefined
  }
  const files: AccountStateFiles = {
    listNames: (directory) => {
      trace.listed.push(directory)
      return listingFails === undefined
        ? Effect.succeed(Object.keys(entries))
        : Effect.fail(
            new PathUnreadable({ path: directory, reason: listingFails }),
          )
    },
    regularFileAt: (path) => {
      const entry = entryAt(path)
      return Effect.succeed(
        entry !== undefined &&
          entry !== "fifo" &&
          !(typeof entry === "object" && "link" in entry),
      )
    },
    readRegularFile: (path) => {
      const failure = failureOf(path)
      if (failure !== undefined) {
        trace.reads.push(`readRegularFile ${path}`)
        return Effect.fail(new PathUnreadable({ path, reason: failure }))
      }
      return Effect.succeed(
        Option.fromNullishOr(bytesOf(path, "readRegularFile")),
      )
    },
  }
  const readIfPresent = (path: string, how: string) => {
    const failure = failureOf(path)
    if (failure !== undefined) {
      trace.reads.push(`${how} ${path}`)
      return Effect.fail(new StateFileFailed({ path, reason: failure }))
    }
    const entry = entryAt(path)
    if (entry === "fifo" || entry === "gone") {
      trace.reads.push(`${how} ${path}`)
      return Effect.fail(new StateFileFailed({ path, reason: "not a file" }))
    }
    return Effect.succeed(Option.fromNullishOr(bytesOf(path, how)))
  }
  const stateFiles: StatusFiles["stateFiles"] = {
    read: (path) =>
      Effect.flatMap(readIfPresent(path, "read"), (found) =>
        Option.match(found, {
          onNone: () =>
            Effect.fail(new StateFileFailed({ path, reason: "missing" })),
          onSome: (bytes) => Effect.succeed(bytes),
        }),
      ),
    readIfPresent: (path) => readIfPresent(path, "readIfPresent"),
  }
  const present = (path: string) => {
    const entry = entryAt(path)
    return Effect.succeed(
      Predicate.isUint8Array(entry) ||
        (typeof entry === "object" &&
          ("changing" in entry ||
            "failsOnce" in entry ||
            "readFails" in entry)),
    )
  }
  return { files, stateFiles, present, trace }
}

/** The reads of a state directory the ledger cannot see: empty. */
export const blindFiles: AccountStateFiles = {
  listNames: () => Effect.succeed([]),
  regularFileAt: () => Effect.succeed(false),
  readRegularFile: () => Effect.succeed(Option.none()),
}
