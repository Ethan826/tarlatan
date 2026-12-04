// What lstat tells of one entry of a launch, never following a link and
// never opening it: its device and inode as exact 64-bit values, whether
// anything is there and whether the user owns it. It stands apart from the
// launch's writes in test-launch-files.ts.
import { Effect, Option, Predicate } from "effect"
import { lstatSync } from "node:fs"
import { userInfo } from "node:os"
import type { IdentityLookup } from "../domain/path-containment.ts"

/**
 * What lstat says identifies an entry, read without following a link
 * (ruling 8), its device and inode as exact 64-bit values (correction 5,
 * finding F1).
 */
export interface EntryIdentity {
  readonly device: bigint
  readonly inode: bigint
  readonly directory: boolean
  readonly link: boolean
}

/**
 * lstat's options for an exact device and inode: 64-bit integers, never numbers
 * (correction 5, finding F1).
 */
export const exactIdentity: { readonly bigint: true } = { bigint: true }

/**
 * The device and inode of the entry at `path`, read with lstat(2), which
 * neither follows a link at the path nor opens anything, so a FIFO cannot
 * block it; none when nothing is there or it cannot be read. The lookup
 * every refusing containment of a launch also decides by (owner's ruling
 * R2, correction 4, finding F1): two spellings of one directory, such as
 * `/System/Volumes/Data/Users/o` and `/Users/o` on macOS, have one
 * identity though the real-path walk keeps both as written. Never throws.
 */
export const diskIdentity: IdentityLookup = (path) =>
  Option.map(
    Option.liftThrowable(() => lstatSync(path, exactIdentity))(),
    (entry) => ({ device: entry.dev, inode: entry.ino }),
  )

/**
 * The numeric id of the user tarlatan runs as, which names the client's own
 * writable area (owner's ruling R2).
 */
export const userId: Effect.Effect<number> = Effect.sync(() => userInfo().uid)

/**
 * The identity of the entry at `path`, read without following a link; none when
 * nothing is there or it cannot be read.
 */
export const entryIdentity = (
  path: string,
): Effect.Effect<Option.Option<EntryIdentity>> =>
  Effect.sync(() =>
    Option.liftThrowable(() => {
      const entry = lstatSync(path, exactIdentity)
      return {
        device: entry.dev,
        inode: entry.ino,
        directory: entry.isDirectory(),
        link: entry.isSymbolicLink(),
      }
    })(),
  )

/**
 * Whether anything, a link or a FIFO included, is at `path`, read with
 * lstat(2), which neither opens nor reads the entry, so a record that
 * cannot be read, or a FIFO, neither fails nor blocks (dogfood-11 ruling
 * 10; correction 2, finding F4). False only when lstat finds nothing
 * there; true when lstat itself fails, so a doubt keeps the review
 * brief's caution. Never fails.
 */
export const entryPresent = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.match(
      Option.liftThrowable(() => lstatSync(path, { throwIfNoEntry: false }))(),
      {
        onNone: () => true,
        onSome: Predicate.isNotUndefined,
      },
    ),
  )

/**
 * Whether the entry at `path`, read without following a link, belongs to the
 * user tarlatan runs as; false when it cannot be read.
 */
export const ownedByUser = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.getOrElse(
      Option.liftThrowable(() => lstatSync(path).uid === userInfo().uid)(),
      () => false,
    ),
  )
