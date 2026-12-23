// Removing a launch's temporary directory once its attempt has settled:
// renamed out of the sandbox's reach, removed, and a warning line when not.
import { Effect, Match, Option, Result, String, pipe } from "effect"
import { basename } from "node:path"
import type { TreeRemoval } from "../runtime/remove-tree.ts"
import {
  type MadeDirectory,
  renameEntry,
} from "../runtime/test-launch-files.ts"
import {
  type EntryIdentity,
  entryIdentity,
} from "../runtime/launch-entry-identity.ts"
import type { LaunchCapabilities } from "./session-context.ts"
import { removedDirectoryName } from "./test-scratch.ts"

/** What a removal uses: the tree removal and the warning line. */
export interface RemovalContext {
  readonly capabilities: Pick<LaunchCapabilities, "removeTree" | "warn">
}

/** Any run of whitespace, line breaks included. */
const whitespaceRun = /\s+/g

/**
 * Removes a launch's temporary directory `made` once the attempt has
 * settled (ruling 8; see the module comment). Never fails: what it could
 * not do is one warning line.
 */
export const removedScratch = (
  context: RemovalContext,
  scratchRoot: string,
  made: MadeDirectory,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const warn = oneLineWarning(context)
    const now = yield* entryIdentity(made.path)
    if (!Option.exists(now, isSameDirectory(made))) {
      return yield* warn(
        String.ReducerConcat.combineAll([
          `tarlatan: left ${made.path} in place: `,
          "it is not the directory this launch made",
        ]),
      )
    }
    return yield* movedAndRemoved(context, scratchRoot, made)
  })

/**
 * The second step of {@link removedScratch}: renames `made` aside under
 * `scratchRoot`, out of the sandbox's reach, then removes it; one warning
 * line when either step fails.
 */
const movedAndRemoved = (
  context: RemovalContext,
  scratchRoot: string,
  made: MadeDirectory,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const { removeTree } = context.capabilities
    const warn = oneLineWarning(context)
    const removed = `${scratchRoot}/${removedDirectoryName}`
    const target = `${removed}/${basename(made.path)}`
    const renamed = yield* Effect.result(renameEntry(made.path, target))
    return yield* Result.match(renamed, {
      onFailure: (failed) =>
        warn(
          String.ReducerConcat.combineAll([
            `tarlatan: left ${made.path} in place: `,
            `it could not be moved aside (${failed.reason})`,
          ]),
        ),
      onSuccess: () =>
        Effect.flatMap(removeTree(target), warnedRemoval(context, target)),
    })
  })

/** The warning, if any, for how the removal of `target` ended. */
const warnedRemoval =
  (context: RemovalContext, target: string) => (removal: TreeRemoval) =>
    Match.valueTags(removal, {
      TreeRemoved: () => Effect.void,
      TreeRemovalSkipped: () =>
        oneLineWarning(context)(
          String.ReducerConcat.combineAll([
            `tarlatan: left ${target}: this Python's shutil.rmtree `,
            "does not avoid symlink attacks",
          ]),
        ),
      TreeRemovalFailed: (failed) =>
        oneLineWarning(context)(
          `tarlatan: could not remove ${target}: ${failed.reason}`,
        ),
    })

/**
 * The context's warning, given one line: every run of whitespace, a line
 * break included, becomes one space, so a removal's warning is one line on
 * the command's error output whatever a reason holds (ruling 8; review
 * finding F7).
 */
const oneLineWarning = (context: RemovalContext) => (line: string) =>
  context.capabilities.warn(
    pipe(line, String.replace(whitespaceRun, " "), String.trim),
  )

/**
 * Whether an entry is still the directory `made`: the same device and inode, a
 * directory and not a link.
 */
const isSameDirectory =
  (made: MadeDirectory) =>
  (entry: EntryIdentity): boolean =>
    entry.device === made.device &&
    entry.inode === made.inode &&
    entry.directory &&
    !entry.link
