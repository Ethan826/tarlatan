// One entry of the Codex home read with `lstat`: what is at a path, read
// without following a link, and only under a real directory. The
// forbidden-entry scan in codex-home.ts builds on it, so it stands apart.
import { Effect, Match, Predicate, Schema } from "effect"
import { lstatSync } from "node:fs"
import { userInfo } from "node:os"
import {
  CodexEntryFound,
  type CodexEntryReading,
  CodexEntryUnchecked,
} from "../domain/codex-home.ts"
import { HomeAbsent, HomeUnreadable } from "../domain/git-home.ts"

/** The error code of a path that does not exist. */
export const missingCode = "ENOENT"

/**
 * The mode bits of st_mode: permissions with set-user-id, set-group-id and
 * sticky.
 */
export const modeBits = 0o7777

/** The reason recorded when a thrown value carries no message. */
export const unknownReason = "unknown error"

/** What `lstat` reads of one entry. */
export type Stats = ReturnType<typeof lstatSync>

/**
 * Reads the entry at a path without following a link at the path, and
 * fails with what `lstat` throws, whose `code` and `message` are read.
 * Production passes {@link localLstat}; a test may pass one that fails as
 * an unprivileged user's would (review D9-REVIEW-13).
 */
export type Lstat = (path: string) => Effect.Effect<Stats, unknown>

/** The file system's own `lstat`. */
export const localLstat: Lstat = (path) =>
  Effect.try({ try: () => lstatSync(path), catch: (cause) => cause })

/**
 * What is at `path`, read with `lstat`: nothing (ENOENT), the entry, or
 * {@link HomeUnreadable} for any other error. Never fails.
 */
export const readEntry = (
  lstat: Lstat,
  path: string,
): Effect.Effect<CodexEntryReading> =>
  Effect.catch(
    Effect.flatMap(lstat(path), (entry) =>
      Effect.try({
        try: (): CodexEntryReading => foundAt(entry),
        catch: (cause) => cause,
      }),
    ),
    (cause) =>
      Effect.succeed(
        isMissing(cause)
          ? new HomeAbsent()
          : new HomeUnreadable({ reason: reasonOf(cause) }),
      ),
  )

/**
 * What is at `path`, whose directory read as `parent`: read only when
 * that directory is a real one; absent when it is absent; unchecked
 * otherwise, so no link above `path` is followed. Never fails.
 */
export const readUnderWith =
  (lstat: Lstat) =>
  (parent: CodexEntryReading, path: string): Effect.Effect<CodexEntryReading> =>
    Match.valueTags(parent, {
      CodexEntryFound: (found) =>
        isRealDirectory(found) ? readEntry(lstat, path) : unchecked,
      HomeAbsent: () => Effect.succeed<CodexEntryReading>(new HomeAbsent()),
      HomeUnreadable: () => unchecked,
      CodexEntryUnchecked: () => unchecked,
    })

/** A path not inspected, since a directory above it is not a real one. */
export const unchecked: Effect.Effect<CodexEntryReading> = Effect.succeed(
  new CodexEntryUnchecked(),
)

/**
 * Whether a reading is a directory whose entries may be inspected: found, real,
 * not a link.
 */
export const isInspectable = (reading: CodexEntryReading): boolean =>
  Schema.is(CodexEntryFound)(reading) && isRealDirectory(reading)

/** Whether a found entry is a directory and not a link. */
export const isRealDirectory = (found: CodexEntryFound): boolean =>
  found.directory && !found.link

/** The entry `lstat` read, as a reading. */
export const foundAt = (entry: Stats): CodexEntryFound =>
  new CodexEntryFound({
    link: entry.isSymbolicLink(),
    directory: entry.isDirectory(),
    regular: entry.isFile(),
    mode: entry.mode & modeBits,
    links: entry.nlink,
    ownerUid: entry.uid,
    userUid: userInfo().uid,
  })

/** Whether a thrown value is `lstat`'s report that nothing is at the path. */
export const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode

/** A thrown value's message. */
export const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
