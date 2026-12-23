// The rules of `tl check` and `tl check waive` (shared session record
// design, section 4; dogfood-26 rulings 3 and 7; dogfood-27 ruling 3), in
// slice F's three phases, each judged only once the one before it passes,
// so `allowed` alone decides these commands and Program reports each
// refusal once: from the log and the configuration (the lock, the hold, a
// usable attempt awaiting its handoff, the current tree known, checks
// configured, a completed check or waiver on the tree); then the process
// listing (a listing that could not be read, a check of any session still
// running); then the observations (the worktree check, the snapshot's raw
// checks, drift).
import { Array as Arr, Match, Option } from "effect"
import type { RunCheck, WaiveCheck } from "../domain/session-commands.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { CheckFactsRead } from "./check-facts.ts"
import {
  type CheckFacts,
  runningRefusals,
  runRefusals,
  waiveRefusals,
} from "./check-admission.ts"
import { type Rule } from "./command-checks.ts"
import { ProcessListingUnreadable } from "./command-refusals-check.ts"
import type { Refusal } from "./command-refusals.ts"
import { lock, stateIs, worktree } from "./command-prerequisites.ts"
import {
  currentTreeKnown,
  inState,
  onCurrentTree,
} from "./command-rules-drift.ts"
import { heldFor } from "./command-rules-restore.ts"
import { snapshotPasses } from "./command-rules-review.ts"
import { awaitsUsable, openSessionOf } from "./session-phases.ts"

/** No reason to refuse: where {@link phased} starts. */
const noRefusal: ReadonlyArray<Refusal> = Arr.empty()

/**
 * The rules of `check` and `check waive` (see the module comment) as one
 * rule over the three phases. Neither takes a grant, pin or hold check.
 */
export const checkRules = (
  command: RunCheck | WaiveCheck,
): ReadonlyArray<Rule> => [
  phased([
    [
      lock,
      heldFor(command),
      stateIs(awaitsUsable),
      inState(awaitsUsable, currentTreeKnown),
      logFactsRule(command),
    ],
    [listingRule],
    [worktree, snapshotPasses, inState(awaitsUsable, onCurrentTree)],
  ]),
]

/**
 * The phases judged in turn: every reason of the first phase whose rules
 * refuse, in their order; none when every phase passes.
 */
export const phased =
  (phases: ReadonlyArray<ReadonlyArray<Rule>>): Rule =>
  (state, checks) =>
    Arr.reduce(phases, noRefusal, (found, phase) =>
      Arr.isReadonlyArrayNonEmpty(found)
        ? found
        : Arr.flatMap(phase, (rule) => rule(state, checks)),
    )

/**
 * What the configuration and the log's checks refuse, slice F's
 * `runRefusals` (with `--again`) or `waiveRefusals` with nothing running:
 * no `checks` block, a completed check on the current tree, a waiver there.
 */
const logFactsRule =
  (command: RunCheck | WaiveCheck): Rule =>
  (state, checks) =>
    factRefusalsOf(command)(logFactsOf(state, checks.checkFacts))

/** Slice F's refusals of `command`'s facts. */
const factRefusalsOf = (
  command: RunCheck | WaiveCheck,
): ((facts: CheckFacts) => ReadonlyArray<Refusal>) =>
  Match.valueTags(command, {
    RunCheck: (run) => (facts: CheckFacts) => runRefusals(facts, run.again),
    WaiveCheck: () => waiveRefusals,
  })

/** The facts slice F's refusals read, with nothing running. */
const logFactsOf = (
  state: SessionState,
  facts: CheckFactsRead,
): CheckFacts => ({
  configured: facts.configured,
  tree: Option.flatMap(openSessionOf(state), (open) => open.currentTree),
  items: facts.items,
  running: Arr.empty(),
})

/**
 * The listing's refusals (dogfood-26 ruling 5): `ProcessListingUnreadable`
 * naming its reason, or a `CheckStillRunning` per check of any session
 * still running; nothing while the listing is awaited.
 */
const listingRule: Rule = (_state, checks) =>
  Match.valueTags(checks.checkFacts.listing, {
    ListingAwaited: () => noRefusal,
    ListingUnreadable: (unreadable) => [
      new ProcessListingUnreadable({ reason: unreadable.reason }),
    ],
    ListingRead: (read) => runningRefusals(read.running),
  })
