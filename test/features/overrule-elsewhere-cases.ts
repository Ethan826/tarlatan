// The three cases review my6mm57i-qdhfyb F1 found missing from the
// overrule elsewhere's property (dogfood-55 fact 4; dogfood-56 ruling 16):
// a second run of a held back-up with the other `--keep-count`, a `ruling
// add --supersedes` of a ruling already superseded, and `check --again`
// after a completed check. The commands judge the held back-up's target
// with both `--keep-count`s and the last superseded ruling
// (overrule-elsewhere-commands.ts); the history supersedes every other
// inserted overrule's ruling where `ruling add` would (`supersedingOf`);
// and the property judges `check` with and without `--again` under the
// observations `checkedOn` gives, `checks` configured and a passed check
// of the current tree.
import { Array as Arr, Option, Schema } from "effect"
import { BackUpRequested, RulingAdded } from "../../src/domain/events.ts"
import type { RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { AddRuling, RunCheck } from "../../src/domain/session-commands.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import { AlreadyChecked } from "../../src/features/command-refusals-check.ts"
import { Allowed, allowed, Refused } from "../../src/features/command-rules.ts"
import { nextRulingId } from "../../src/features/rulings.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { checkOf, configured, passed } from "./check-gate-fixtures.ts"
import { good } from "./command-fixtures.ts"
import { sessionId } from "./session-fixtures.ts"

/** A verdict of the rules. */
type Verdict = ReturnType<typeof allowed>

/** The text of a ruling that supersedes an overrule's ruling. */
const supersedingText = "The earlier ruling is withdrawn."

/** The back-up request `events` leave held, if any. */
export const heldBackUpOf = (
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<BackUpRequested> =>
  Option.filter(heldRequestOf(events), Schema.is(BackUpRequested))

/** The restore request `events` leave held, if any. */
const heldRequestOf = (events: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(openSessionOf(foldSession(events).state), (open) =>
    Option.map(open.heldRestore, (held) => held.request),
  )

/** Whether `event` is a `RulingAdded` that supersedes a ruling. */
const isSuperseding = (event: ProjectEvent): event is RulingAdded =>
  Schema.is(RulingAdded)(event) && Option.isSome(event.supersedes)

/** The ruling `ruling` supersedes. */
const supersedesOf = (ruling: RulingAdded) => ruling.supersedes

/** The ruling the last superseding `RulingAdded` of `events` names. */
export const supersededRulingOf = (
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<RulingId> =>
  Option.flatMap(Arr.findLast(events, isSuperseding), supersedesOf)

/**
 * The `RulingAdded` that `ruling add --supersedes <superseded>` appends
 * after `events`, with the id `nextRulingId` gives; none where the rules
 * refuse it.
 */
export const supersedingOf = (
  events: ReadonlyArray<ProjectEvent>,
  superseded: RulingId,
): ReadonlyArray<RulingAdded> => {
  const { state } = foldSession(events)
  const command = new AddRuling({ supersedes: Option.some(superseded) })
  if (!Schema.is(Allowed)(allowed(command, state, good))) return []
  const rulingId = Option.map(openSessionOf(state), nextRulingId)
  return Option.toArray(Option.map(rulingId, supersedingRuling(superseded)))
}

/** Ruling `rulingId`, which supersedes `superseded`. */
const supersedingRuling = (superseded: RulingId) => (rulingId: RulingId) =>
  new RulingAdded({
    sessionId,
    rulingId,
    text: supersedingText,
    supersedes: Option.some(superseded),
  })

/** The current tree of `state`, if it has one. */
const currentOf = (state: SessionState) =>
  Option.flatMap(openSessionOf(state), (open) => open.currentTree)

/**
 * The observations of `good` with `checks` configured and a passed check
 * of the current tree of `state`; none when it has no current tree.
 */
const checkedOn = (state: SessionState): Option.Option<CommandChecks> =>
  Option.map(currentOf(state), (tree) => ({
    ...good,
    checkFacts: configured([checkOf("op-check", tree, passed)]),
  }))

/** `check`, then `check --again`. */
const checkCommands = [
  new RunCheck({ again: false }),
  new RunCheck({ again: true }),
]

/**
 * The verdicts of `check` and of `check --again` after a completed check
 * of the current tree of `state`, in that order; none when it has no
 * current tree.
 */
export const checkedVerdicts = (state: SessionState) =>
  Option.map(checkedOn(state), (checks) =>
    checkCommands.map((command) => allowed(command, state, checks)),
  )

/**
 * The cases reached after `prefix`, whose `check` verdicts are `checked`:
 * a held back-up, whose target the commands judge with either
 * `--keep-count`; a superseded ruling, which `ruling add --supersedes`
 * names; and `check --again` judged after a completed check.
 */
export const casesAt = (
  prefix: ReadonlyArray<ProjectEvent>,
  checked: ReturnType<typeof checkedVerdicts>,
): ReadonlyArray<string> => [
  ...(Option.isSome(heldBackUpOf(prefix)) ? ["held back-up rerun"] : []),
  ...(Option.isSome(supersededRulingOf(prefix)) ? ["superseded ruling"] : []),
  ...(checkAgainJudged(checked) ? ["check --again"] : []),
]

/**
 * Whether `verdicts` judge `check --again` where the completed check
 * refuses `check` with `AlreadyChecked`.
 */
const checkAgainJudged = (
  verdicts: ReturnType<typeof checkedVerdicts>,
): boolean => Option.exists(verdicts, ([once]) => refusedChecked(once))

/** Whether `verdict` refuses `check` with `AlreadyChecked`. */
const refusedChecked = (verdict: Verdict | undefined): boolean =>
  Schema.is(Refused)(verdict) && verdict.reasons.some(Schema.is(AlreadyChecked))
