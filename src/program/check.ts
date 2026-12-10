// `tl check [--again] [--follow]` (shared session record design, section 4;
// dogfood-26 rulings 2 to 6). Under the project lock for the whole run, as
// `task review` holds it: the admission (check-admission.ts); then
// `CheckIntended` with `LauncherRecorded` in one append, and the
// operation announced; then every leftover directory of a check that ended
// or reads as interrupted removed, any failure shown on stderr; then the
// run (check-run.ts), each entry's records appended as it ends; then
// `CheckEnded`; then the check's own directory removed with
// `removeTree`, a failure shown on stderr after `CheckEnded` and failing
// nothing, unless an entry was `Lost`, whose group may still be using the
// directory: it is left for the next check to remove (ruling 4). It takes
// no grant, ledger charge, quota hold or waiver, and never touches the
// session line. It prints the check's read outcome, so a check whose
// command timed out prints `NotRun(TimedOut)` while its `CheckEnded` holds
// `Failed` (dogfood-35 rulings 1 and 5). A check that ran is a result
// whatever its outcome; only an output that could not be published fails
// the command, after `CheckEnded(NotRun(OutputUnpublished))`, with stdout
// empty and exit 1.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { TreeRemoved } from "../runtime/remove-tree.ts"
import { CheckEnded, CheckIntended } from "../domain/check-events.ts"
import { OpId } from "../domain/ids.ts"
import { RunCheck } from "../domain/session-commands.ts"
import { leavesDirectory } from "../features/check-outcome.ts"
import { readOutcome } from "../features/check-read-outcome.ts"
import type { CheckEnding } from "../domain/check-endings.ts"
import type { CheckCommandRecorded } from "../domain/check-events.ts"
import { appenderAt } from "./check-append.ts"
import { checkAdmitted } from "./check-admission.ts"
import type {
  CheckContext,
  CheckOptions,
  CheckResult,
  PrintedEntry,
} from "./check-context.ts"
import { checkDirectoryOf, ranCheck } from "./check-run.ts"
import { launcherRecord } from "./launcher-record.ts"

/**
 * Runs `tl check` (see the module comment) and returns what it prints.
 * Fails with `CommandRefused` before anything is appended, with a failed
 * publication after `CheckEnded`, and with any capability's failure.
 */
export const runCheck = (context: CheckContext, options: CheckOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities, settings } = context
      yield* capabilities.lock
      const admitted = yield* checkAdmitted(
        context,
        new RunCheck({ again: options.again }),
      )
      const checks = yield* Effect.fromOption(settings.checks)
      const intended = new CheckIntended({
        sessionId: admitted.session.opened.sessionId,
        opId: OpId.make(yield* capabilities.newId),
        tree: admitted.tree,
        setup: checks.setup,
        commands: checks.commands,
        again: options.again,
      })
      const launcher = yield* launcherRecord(capabilities, intended.opId)
      const position = yield* capabilities.log.append(admitted.read.position, [
        intended,
        launcher,
      ])
      yield* capabilities.announce(intended.opId)
      return yield* checkRan(context, intended, admitted, position)
    }),
  )

/**
 * The check after its intent: leftovers removed, the run, its end, its
 * directory removed, and what `tl check` prints.
 */
const checkRan = (
  context: CheckContext,
  intended: CheckIntended,
  admitted: Effect.Success<ReturnType<typeof checkAdmitted>>,
  position: Parameters<typeof appenderAt>[1],
) =>
  Effect.gen(function* () {
    const append = yield* appenderAt(context.capabilities.log, position)
    yield* Effect.forEach(admitted.leftovers, removedQuietly(context), {
      discard: true,
    })
    const ran = yield* ranCheck(context, append, admitted.session, intended)
    const ended = new CheckEnded({ opId: intended.opId, outcome: ran.outcome })
    yield* append([ended])
    if (!leavesDirectory(Arr.map(ran.entries, endingOf)))
      yield* removedQuietly(context)(intended.opId)
    yield* Option.match(ran.unpublished, {
      onNone: () => Effect.void,
      onSome: (failed) => Effect.fail(failed),
    })
    return {
      opId: intended.opId,
      tree: intended.tree,
      outcome: readOutcome(ended, ran.entries),
      commands: Arr.map(ran.entries, printedEntry),
    } satisfies CheckResult
  })

/**
 * Removes check `opId`'s directory when anything is there, with
 * `removeTree`; a removal that does not finish is shown on stderr and
 * fails nothing.
 */
const removedQuietly = (context: CheckContext) => (opId: OpId) =>
  Effect.gen(function* () {
    const { checkFiles, removeTree, warn } = context.capabilities
    const directory = checkDirectoryOf(context.settings.stateDir, opId)
    if (!(yield* checkFiles.present(directory))) return
    const removal = yield* removeTree(directory)
    if (!Schema.is(TreeRemoved)(removal))
      yield* warn(`check directory not removed: ${directory}`)
  })

/** A record's ending. */
const endingOf = (record: CheckCommandRecorded): CheckEnding => record.ending

/** An entry as `tl check` prints it. */
const printedEntry = (record: CheckCommandRecorded): PrintedEntry => ({
  name: record.name,
  ending: record.ending,
  durationMs: record.durationMs,
})
