// The scratch directory a launch with test commands makes its temporary
// directories in: each level judged as a store directory, made 0700, owned.
import { Effect, Match, Option, Schema } from "effect"
import { TestLaunchPathRefused } from "../domain/test-commands.ts"
import {
  type StoreDirectoryParentMissing,
  type StoreDirectoryRefused,
  UseStoreDirectory,
} from "../domain/store-directory.ts"
import {
  judgeCreatedStoreDirectory,
  judgeStoreDirectory,
  parentOf,
} from "../features/store-directory.ts"
import {
  createStoreDirectory,
  readStoreDirectory,
} from "../runtime/store-directory.ts"
import { ownedByUser } from "../runtime/test-launch-files.ts"
import { homeUnset, realOf } from "./test-real-paths.ts"

/** The role the scratch directory's refusals name. */
export const scratchRole = "the scratch directory"

/**
 * The directory under the scratch directory that removal renames into (ruling
 * 8).
 */
export const removedDirectoryName = "removed"

/**
 * The scratch directory's real path, after each of its parent, itself
 * and its `removed` directory is judged as a store directory is judged,
 * without following a link at the path, and made 0700 when absent; a
 * link, anything but a directory, or a directory of another user is
 * refused (ruling 3; review M1).
 */
export const preparedScratchRoot = (scratchRoot: Option.Option<string>) =>
  Effect.gen(function* () {
    const root = yield* Effect.fromOption(scratchRoot, () =>
      homeUnset(scratchRole),
    )
    yield* Effect.forEach(
      [parentOf(root), root, `${root}/${removedDirectoryName}`],
      preparedLevel,
      { discard: true },
    )
    return yield* realOf(scratchRole, root)
  })

/**
 * The file system one scratch level is prepared with: the store
 * directory's reading and creation, and whether an entry is the user's
 * own. Tests substitute one to lose the `mkdir` race to another user.
 */
export interface ScratchLevelFiles {
  /** What is at a level, read without following a link. */
  readonly read: typeof readStoreDirectory
  /** Makes a level, mode 0700; fails when `mkdir` or `chmod` fails. */
  readonly create: typeof createStoreDirectory
  /** Whether the entry at a level is the user's own. */
  readonly owned: typeof ownedByUser
}

/** The disk's scratch-level calls. */
const diskScratchLevel: ScratchLevelFiles = {
  read: readStoreDirectory,
  create: createStoreDirectory,
  owned: ownedByUser,
}

/**
 * One level of the scratch directory over `files`: used when it is the
 * user's own directory, made when absent. Its owner is checked after
 * either branch: when `mkdir` loses a race, the directory another process
 * made in between passes the store-directory judgment, and is refused
 * here when another user owns it (ruling 3; correction 3, finding F2).
 */
export const preparedLevelWith = (files: ScratchLevelFiles) => (path: string) =>
  Effect.gen(function* () {
    const action = yield* Effect.mapError(
      Effect.fromResult(judgeStoreDirectory(path, yield* files.read(path))),
      (refused) => scratchRefused(path, refusalReason(refused)),
    )
    if (!Schema.is(UseStoreDirectory)(action)) yield* createdLevel(files, path)
    yield* requireOwned(files, path)
  })

/** One level of the scratch directory made, then read again and judged. */
const createdLevel = (files: ScratchLevelFiles, path: string) =>
  Effect.gen(function* () {
    const created = yield* Effect.result(files.create(path))
    yield* Effect.mapError(
      Effect.fromResult(
        judgeCreatedStoreDirectory(path, created, yield* files.read(path)),
      ),
      (refused) => scratchRefused(path, refusalReason(refused)),
    )
  })

/** One level of the scratch directory on disk. */
const preparedLevel = preparedLevelWith(diskScratchLevel)

/** Refuses a scratch level another user owns. */
const requireOwned = (files: ScratchLevelFiles, path: string) =>
  Effect.flatMap(files.owned(path), (owned) =>
    owned
      ? Effect.void
      : Effect.fail(scratchRefused(path, "belongs to another user")),
  )

/** The reason a store-directory judgment gives. */
const refusalReason = (
  refused: StoreDirectoryParentMissing | StoreDirectoryRefused,
): string =>
  Match.valueTags(refused, {
    StoreDirectoryRefused: (judged) => judged.reason,
    StoreDirectoryParentMissing: (missing) =>
      `its parent ${missing.parent} is missing`,
  })

/** The refusal of the scratch level `path` for `reason`. */
const scratchRefused = (path: string, reason: string) =>
  new TestLaunchPathRefused({ role: scratchRole, path, reason })
