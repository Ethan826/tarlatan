// One untracked file of the worktree read without following a link and
// described for the manifest: its kind, its mode and its content's digest.
import { Effect, Match } from "effect"
import { UncommittedEntryUnreadable } from "../domain/task-review.ts"
import { type UntrackedEntry } from "../format/uncommitted-manifest.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import type {
  LinkRead,
  ReadWorktreeEntry,
  RegularRead,
  WorktreeEntryReading,
} from "../runtime/worktree-entries.ts"

/**
 * One listed path, relative to the worktree at `root`, read and described for
 * the manifest.
 */
export const untrackedEntry =
  (readEntry: ReadWorktreeEntry, root: string) => (path: string) =>
    Effect.map(
      Effect.flatMap(readEntry(`${root}/${path}`), contentOf(path)),
      (content): UntrackedEntry => ({
        path,
        content,
      }),
    )

/**
 * An untracked entry's contents in the manifest (dogfood-18a rulings 2
 * and 5): a regular file by its bytes' SHA-256 and whether its owner may
 * execute it, a link by its text's SHA-256, anything else by its kind,
 * `other`. An entry gone or unreadable is not recorded: the review fails
 * with {@link UncommittedEntryUnreadable}, `absent` or the reader's reason.
 */
const contentOf =
  (path: string) =>
  (
    reading: WorktreeEntryReading,
  ): Effect.Effect<string, UncommittedEntryUnreadable> =>
    Match.valueTags(reading, {
      RegularRead: (regular) => Effect.succeed(regularContent(regular)),
      LinkRead: (link) => Effect.succeed(linkContent(link)),
      OtherRead: () => Effect.succeed("other"),
      EntryAbsent: () =>
        Effect.fail(
          new UncommittedEntryUnreadable({ path, reason: absentReason }),
        ),
      EntryUnreadable: (unreadable) =>
        Effect.fail(
          new UncommittedEntryUnreadable({ path, reason: unreadable.reason }),
        ),
    })

/**
 * A regular file's description: its mode, plain or executable, and its bytes'
 * SHA-256.
 */
const regularContent = (regular: RegularRead) =>
  `file ${modeWord(regular)} ${sha256Of(regular.bytes)}`

/** The word for a regular file's mode: `executable` or `plain`. */
const modeWord = (regular: RegularRead) =>
  regular.executable ? "executable" : "plain"

/** A link's description: its text's SHA-256; the target is never read. */
const linkContent = (link: LinkRead) => `link ${sha256Of(link.text)}`

/**
 * The reason of an {@link UncommittedEntryUnreadable} for an entry that was
 * gone when read.
 */
export const absentReason = "absent"
