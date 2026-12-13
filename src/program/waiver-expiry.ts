// The expiries of the one-attempt waiver rule in a launch command
// (design "Waivers"; review items B15 and R01). An admitted attempt
// expires, in batch I, every armed waiver its `Intended` does not name.
// An attempt stopped by a deliberate refusal decides with the waivers as
// it read them, then, still under the lock, appends a `WaiverExpired` for
// every waiver armed at that point. A storage failure, a failed git or
// process call, and a crash (a defect or an interruption) expire nothing,
// so the retry after batch W still launches with its waiver.
//
// Every typed failure a launch attempt can stop with is classified in
// `isRefusal`, an exhaustive match over the tags of `AttemptStop`. A
// launch whose error type holds a failure outside `AttemptStop` does not
// compile, and neither does a match that leaves a tag of `AttemptStop`
// out, so a new failure cannot slip past the rule unclassified.
import { Array as Arr, Effect, Match, Option } from "effect"
import { WaiverExpired } from "../domain/events.ts"
import type { WaiverId } from "../domain/ids.ts"
import type { ArmedWaivers } from "../domain/session-line.ts"
import { foldSession } from "../features/session.ts"
import { unusedWaivers } from "../features/waiver.ts"
import {
  type AttemptStop,
  fileDecisions,
  gitDecisions,
  ruleDecisions,
  storeDecisions,
  testLaunchDecisions,
} from "./attempt-stops.ts"
import { changeDecisions } from "./attempt-stops-changes.ts"
import { checkOutputDecisions } from "./attempt-stops-check.ts"
import { findingsFileDecisions } from "./attempt-stops-findings.ts"
import { readLog } from "./command-start.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * Whether a failure is a deliberate refusal, which expires every armed
 * waiver, or a failure to read, write or run, which expires none. A
 * refusal is tarlatan deciding, from what it read, that the attempt must
 * not launch: the rules (a worktree judged unready among them, but not a
 * refusal that holds `Drift`, for which nothing is appended; design section
 * 3, dogfood-22 correction finding 3), quota, a
 * refused `--waive`, a lost race at batch I, a missing or changed
 * recorded file, a file that is not UTF-8, a missing or undecodable
 * findings file or one that breaks the findings file contract
 * (`FindingsFileMalformed`, dogfood-40a ruling 2), an unsafe profile
 * path, a check command the profile refuses (owner ruling of
 * 2026-11-24), refused attribute sources, the snapshot's refusals, a
 * kept ref's name refused for an unsafe id (dogfood-8), and, for a
 * review, a configured Codex pin neither the verified one nor one the
 * owner accepted (dogfood-29), a refused Codex home and a missing
 * reviewer login
 * (`CodexPinUnverified`, `CodexHomeRefused`, `CodexLoginMissing`;
 * dogfood-9, each judged from what was read, a home that could not be
 * read included, as git's home is). Attribute sources count as refused when any
 * source that was read is refused, even beside one that could not be
 * read. A failure is a store, file, git command or process that did not
 * do its work, after which a retry may succeed with the same consent: a
 * file read that failed, git output that does not decode, a path `stat`
 * could not inspect and attribute sources that could not be read while
 * every one read passed (`AttributeSourcesUnread`; owner ruling on B11c
 * and R01, 2026-11-20) among them, as are a failed `commit-tree` or
 * `update-ref` of a kept tree, an existing ref included, and an
 * unreadable `info/exclude` (`KeptRefFailed`, `ExcludeUnreadable`;
 * dogfood-8 owner ruling 3). Callers keep a
 * failure's own tag and never turn it into a refusal's (focused review
 * of R01). `NoSuchElementError` arises only when state the rules
 * required is missing, which is a fault, not a decision.
 * `ClientStartFailed` and `RawOutputFailed` come after batch I, which
 * already settled every waiver.
 *
 * A launch with test commands (dogfood-11 ruling 9) is refused, before
 * admission and from what was read, for a program preflight did not find
 * (`TestProgramMissing`), a refused `writablePaths` entry
 * (`WritablePathRefused`), a missing or too old Node (`NodeUnusable`), a
 * path where the agent may write or a refused scratch directory
 * (`TestLaunchPathRefused`), and, as the profile's second guard, a test
 * command the decoder would refuse (`TestCommandRefused`). The launch
 * files it could not make after admission (`TestLaunchFilesFailed`) are a
 * failure. A review's check output file that changed or is missing
 * (`CheckOutputChanged`, `CheckOutputUnreadable`) is a refusal; any other
 * failure to read it is `StateFileFailed` (dogfood-27 ruling 6). A
 * `CheckRequired`, refused from the log alone, keeps the waivers, as
 * `Drift` does (dogfood-27 ruling 2). An earlier change whose paths could
 * not be compared with the brief's tree (`EarlierChangeUncompared`) is a
 * git read that failed (dogfood-37 ruling 3).
 */
export const isRefusal: (stop: AttemptStop) => boolean =
  Match.type<AttemptStop>().pipe(
    Match.tagsExhaustive({
      ...ruleDecisions,
      ...fileDecisions,
      ...changeDecisions,
      ...gitDecisions,
      ...storeDecisions,
      ...testLaunchDecisions,
      ...checkOutputDecisions,
      ...findingsFileDecisions,
    }),
  )

/** A `WaiverExpired` for every waiver in `armed` but `used`. */
export const expiriesBeside = (
  armed: ArmedWaivers,
  used: Option.Option<WaiverId>,
): ReadonlyArray<WaiverExpired> =>
  Arr.map(
    unusedWaivers(armed, used),
    (waiverId) => new WaiverExpired({ waiverId }),
  )

/**
 * Runs `attempt`; when it fails with a failure {@link isRefusal}
 * calls a refusal, appends a `WaiverExpired` for every waiver armed in
 * the log as it is now, then fails with the refusal. Must run under the
 * project lock. A failed append fails with its own error instead. A
 * defect or an interruption is not a typed failure and expires nothing.
 */
export const expiringOnRefusal = <A, E extends AttemptStop, R>(
  context: SessionContext,
  attempt: Effect.Effect<A, E, R>,
) =>
  Effect.tapError(attempt, (error) =>
    isRefusal(error) ? expireArmed(context) : Effect.void,
  )

/** Appends a `WaiverExpired` for every armed waiver, if any. */
const expireArmed = (context: SessionContext) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const expiries = expiriesBeside(
      foldSession(read.events).armedWaivers,
      Option.none(),
    )
    if (Arr.isReadonlyArrayNonEmpty(expiries))
      yield* context.capabilities.log.append(read.position, expiries)
  })
