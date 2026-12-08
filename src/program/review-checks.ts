// The review brief's "Checks on this tree" from the log and the output
// files (dogfood-27 rulings 5 and 6): the completed check or waiver that
// stands on the reviewed tree, as status's `satisfied` names it, with each
// shown entry's output file read once. The read is Runtime's
// `readRegularFile` (finding F1 of review mxey853a-cf34g0): one open with
// O_RDONLY | O_NONBLOCK | O_NOFOLLOW, judged with fstat(2), and only a
// regular file read through that descriptor, so a FIFO in the file's place
// cannot block the review under the project lock. The digest and the tail
// come from the same bytes: a file whose SHA-256 differs from its record
// (any byte, the omitted part included) is `CheckOutputChanged`; a missing
// file, anything but a regular file there (a FIFO, a directory, a link),
// or a file recorded with no digest is `CheckOutputUnreadable`; any other
// failure to read it is `StateFileFailed`. A review reads them while
// preparing its launch, so each stops it before batch I.
import { Effect, Option } from "effect"
import type {
  CheckCommandRecorded,
  CheckWaived,
} from "../domain/check-events.ts"
import type { Revision } from "../domain/ids.ts"
import type { CheckFactsRead } from "../features/check-facts.ts"
import { isWaiver } from "../features/check-record.ts"
import { standingItemOn } from "../features/check-shown.ts"
import { outputTail } from "../format/brief-check-tail.ts"
import {
  CheckedTree,
  type ChecksOnTree,
  type EntryShown,
  showsOutput,
  WaivedTree,
} from "../format/brief-checks.ts"
import type { PathUnreadable } from "../domain/worktree-errors.ts"
import { lenientUtf8 } from "../runtime/child-output.ts"
import type { ReadRegularFile } from "../runtime/regular-file-read.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { StateFileFailed } from "../runtime/state-file-failure.ts"
import {
  CheckOutputChanged,
  CheckOutputUnreadable,
} from "./check-output-errors.ts"

/** Why an output file stops the review, or fails it. */
export type OutputStop =
  CheckOutputChanged | CheckOutputUnreadable | StateFileFailed

/**
 * What stands on `tree` for the brief, from `facts` (none without `checks`
 * configured or with nothing standing), each shown entry's output read
 * once with `read`; see the module comment for the failures.
 */
export const checksOnTree = (
  read: ReadRegularFile,
  facts: CheckFactsRead,
  tree: Revision,
) =>
  Option.match(standingItemOn(facts, tree), {
    onNone: () => Effect.succeed(Option.none<ChecksOnTree>()),
    onSome: (item) =>
      isWaiver(item)
        ? Effect.succeed(Option.some(waivedTree(item)))
        : Effect.map(
            Effect.forEach(item.entries, entryShown(read)),
            checkedTree,
          ),
  })

/** A waiver as what stands on the tree. */
const waivedTree = (waived: CheckWaived): ChecksOnTree =>
  new WaivedTree({ waived })

/** A check's entries as what stands on the tree, shown leniently. */
const checkedTree = (
  entries: ReadonlyArray<EntryShown>,
): Option.Option<ChecksOnTree> =>
  Option.some(new CheckedTree({ entries, utf8: lenientUtf8 }))

/**
 * One entry with its output's tail, read and checked when the brief shows
 * it and the entry names a file; none otherwise. Only the tail, a copy of
 * its own, outlives the read (correction finding F3), so the review holds
 * no whole archive while it prepares the rest of the brief.
 */
const entryShown =
  (read: ReadRegularFile) =>
  (entry: CheckCommandRecorded): Effect.Effect<EntryShown, OutputStop> =>
    Option.match(shownFile(entry), {
      onNone: () => Effect.succeed({ entry, output: Option.none() }),
      onSome: (path) =>
        Effect.map(verifiedOutput(read, entry, path), (bytes): EntryShown => ({
          entry,
          output: Option.some(outputTail(bytes)),
        })),
    })

/** The output file of `entry` the brief shows, none when it shows none. */
const shownFile = (entry: CheckCommandRecorded): Option.Option<string> =>
  showsOutput(entry.ending) ? entry.outputFile : Option.none()

/**
 * The bytes of `entry`'s output file at `path`, read once and checked
 * against its recorded digest (see the module comment).
 */
const verifiedOutput = (
  read: ReadRegularFile,
  entry: CheckCommandRecorded,
  path: string,
) =>
  Effect.gen(function* () {
    const named = { opId: entry.opId, index: entry.index, path }
    const unreadable = () => new CheckOutputUnreadable(named)
    const digest = yield* Effect.fromOption(entry.outputDigest, unreadable)
    const regular = yield* Effect.mapError(read(path), stateFileFailed)
    const bytes = yield* Effect.fromOption(regular, unreadable)
    return sha256Of(bytes) === digest
      ? bytes
      : yield* new CheckOutputChanged(named)
  })

/**
 * A read that failed for any reason but that no regular file is there, as
 * the state file failure that keeps armed waivers.
 */
const stateFileFailed = (failure: PathUnreadable) =>
  new StateFileFailed({ path: failure.path, reason: failure.reason })
