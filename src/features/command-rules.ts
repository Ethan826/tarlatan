// The prerequisite matrix of the assisted session's commands (plan
// "Commands and their prerequisites", AC1, and its close rules). Each
// command checks only its own prerequisites, so the owner's exits
// (`status`, `step-ended`, `close`) stay reachable when the worktree, a
// client or a file is broken. Program observes the facts in
// `CommandChecks`; Features only decides, the moved-HEAD rule included
// (owner ruling of 2026-11-23, dogfood-3a).
import { Array as Arr, Match, Number as Num, Option, Schema } from "effect"
import type { Client } from "../domain/clients.ts"
import { type Hold, Quota } from "../domain/holds.ts"
import {
  BackUpRequested,
  RetryRequested,
  type SnapshotKept,
} from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import {
  type AddRuling,
  type BackUp,
  type BackUpTarget,
  BackUpToAttempt,
  BackUpToOpen,
  CloseKinds,
  type GrantRounds,
  type Overrule,
  type SessionClose,
  type SessionCommand,
  type StepEnded,
} from "../domain/session.ts"
import {
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
  type OpenSession,
  type RestoreRequest,
  type SessionAttempt,
  type SessionState,
} from "../domain/session-state.ts"
import {
  CorrectionsExhausted,
  CorrectionsRemain,
  FindingNotRecorded,
  FindingOverruledAlready,
  HeldBy,
  LockNotHeld,
  movedHead,
  NoKeptStart,
  NoKeptTree,
  NotABackUpTarget,
  NotAttested,
  PinMismatch,
  Refusal,
  ReportsNotIntact,
  RestoreHeld,
  ReviewNotAwaited,
  RoundsLimitUnsafe,
  RulingSuperseded,
  RulingUnknown,
  SnapshotRefused,
  TreeChanged,
  WorktreeCheckFailed,
  WrongState,
  stepEndedRefusals,
} from "./command-refusals.ts"
import { blocks } from "./holds.ts"
import { isOverruled, recordedFinding, rulingOf } from "./rulings.ts"
import {
  awaitsClose,
  awaitsCorrection,
  awaitsReReview,
  awaitsReview,
  awaitsUnconverged,
  awaitsUsable,
  noneOpen,
  openSessionOf,
  openWithoutIncomplete,
} from "./session-phases.ts"

/** The refusal reasons; see command-refusals.ts. */
export {
  LockNotHeld,
  WrongState,
  WorktreeCheckFailed,
  PinMismatch,
  HeldBy,
  ReportsNotIntact,
  NotAttested,
  SnapshotRefused,
  TreeChanged,
  CorrectionsExhausted,
  CorrectionsRemain,
  RoundsLimitUnsafe,
  NotIncomplete,
  WrongGrant,
  AlreadyAttested,
  HeadMoved,
  RulingUnknown,
  RulingSuperseded,
  FindingNotRecorded,
  FindingOverruledAlready,
  ReviewNotAwaited,
  RestoreHeld,
  NoKeptStart,
  NotABackUpTarget,
  NoKeptTree,
  Refusal,
} from "./command-refusals.ts"

/**
 * Corrections allowed per session before any grant (plan decision P9);
 * see {@link correctionLimit}.
 */
export const maxCorrections = 2

/**
 * The open session's correction limit (v0.2.0 design, "The correction
 * limit"): {@link maxCorrections} plus the counts of the session's grants
 * of rounds, each an owner's `rounds grant`. Only the open session's own
 * grants count, so a grant never carries into the next session. The
 * design flags the sum as an invented, trivial algorithm.
 *
 * The limit saturates at `Number.MAX_SAFE_INTEGER` (coordinator's ruling
 * on dogfood-7, finding F4). A log tarlatan writes never exceeds it, though
 * it may reach it, since the `GrantRounds` rule refuses a grant that
 * would pass it; a log
 * edited by hand, with grants whose sum passes it, folds to exactly
 * `Number.MAX_SAFE_INTEGER`, so the limit is never inexact and the
 * refusals that carry it still validate.
 */
export const correctionLimit = (session: OpenSession): number =>
  saturated(maxCorrections + roundsGrantedIn(session))

/**
 * The rounds the open session's grants add, the sum of their counts,
 * saturated as {@link correctionLimit} is. A sum past
 * `Number.MAX_SAFE_INTEGER` may be inexact, but it is not below it, so
 * the saturated result is exact.
 */
const roundsGrantedIn = (session: OpenSession): number =>
  saturated(
    Arr.reduce(session.roundsGranted, 0, (sum, granted) => sum + granted.count),
  )

/** `n`, or `Number.MAX_SAFE_INTEGER` if `n` is larger. */
const saturated = (n: number): number => Num.min(n, Number.MAX_SAFE_INTEGER)

/** A snapshot taken for this command: its tree, and whether it passed the raw checks. */
export interface SnapshotCheck {
  readonly tree: Revision
  readonly passedRawChecks: boolean
}

/**
 * The facts Program observes before deciding a command. `provider` is
 * the client the command would launch and `pinMatches` its version pin;
 * `head` is the supervisor worktree's HEAD, if one was read (none when
 * the command reads none or the worktree check judged the worktree
 * unready); `holds` are the holds in place, with quota holds released by
 * readings already left out; `snapshot` is the snapshot taken for this
 * command, if one was; `keptStart` is, for `retry`, the log's
 * `SnapshotKept(KeptAtStart)` of the ended attempt, none when the log has
 * none or the command is not `retry` (dogfood-8b owner ruling 7);
 * `keptTarget` is, for `back-up`, the open session's `SnapshotKept` of the
 * tree its target restores (a review's start, another attempt's end, or
 * the open), none when the log has none or the command is not `back-up`
 * (dogfood-8c owner ruling 5).
 */
export interface CommandChecks {
  readonly lockHeld: boolean
  readonly worktreeCheckPassed: boolean
  readonly head: Option.Option<Revision>
  readonly provider: Client
  readonly pinMatches: boolean
  readonly holds: ReadonlyArray<Hold>
  readonly reportsIntact: boolean
  readonly attested: boolean
  readonly snapshot: Option.Option<SnapshotCheck>
  readonly keptStart: Option.Option<SnapshotKept>
  readonly keptTarget: Option.Option<SnapshotKept>
}

/**
 * The command may run. `waiverStep` is true when a quota hold of the
 * launched provider is in place, so the launch goes to the waiver step
 * (plan "Write protocol", step 3) instead of plain admission.
 */
export class Allowed extends Schema.TaggedClass<Allowed>()("Allowed", {
  waiverStep: Schema.Boolean,
}) {}

/** The command may not run, for every reason in `reasons`. */
export class Refused extends Schema.TaggedClass<Refused>()("Refused", {
  reasons: Schema.NonEmptyArray(Refusal),
}) {}

/** One prerequisite: the reasons it fails for, none when it holds. */
type Rule = (
  state: SessionState,
  checks: CommandChecks,
) => ReadonlyArray<Refusal>

/**
 * Decides `command` in `state` with `checks`, by the plan's matrix:
 * `status` always; `session open` with no session open; `implement` in
 * an open session with no attempt; `review` after a usable implement or
 * correct, or again on the reviewed tree after a review asking for
 * changes once one of its findings is overruled; `correct` after a
 * review asking for changes, up to the session's
 * {@link correctionLimit};
 * `reject` while a usable attempt awaits its handoff; `step-ended` for
 * an incomplete attempt and its grant, once; `close` by the close rules;
 * `ruling add` in an open session with no incomplete attempt,
 * superseding only a recorded ruling not yet superseded; `overrule` of a
 * recorded finding, not yet overruled, of a review asking for changes
 * that awaits its handoff (v0.2.0), a qualified id naming that review
 * (dogfood-14); `rounds grant` in an open session
 * with no incomplete attempt, while the raised limit stays a safe
 * integer; `retry` in `Interrupted` with exactly one ended attempt,
 * attested, with the worktree check passing and the attempt's start tree
 * kept (dogfood-8b); `back-up`, each rule judged only once the one before
 * it passes, so each refusal stands alone: the lock, no hold but its own,
 * an open session with no incomplete attempt (`OpenNoAttempt`,
 * `AwaitingHandoff` or `Rejected`), a target among the session's
 * `backUpTargets`, `--attest`, the worktree check passing and the
 * target's tree kept (dogfood-8c owner rulings 6 and 7; the hold right
 * after the lock, as owner finding R2 of the correction asks, so
 * `NotAttested` never joins `RestoreHeld`, and the lock in the same chain,
 * so `LockNotHeld` never joins either, owner finding F6). While a restore holds the session, every
 * command but `status` is refused with `RestoreHeld`, except the same
 * command again (for `back-up`, the same target and `keepCount`) and one
 * close: `--interrupted` for a held retry, `--abandoned` for a held
 * back-up (dogfood-8b owner ruling 5; dogfood-8c owner ruling 7). Every command but `status` needs the
 * lock; the launches also need the worktree check, a HEAD on the
 * session's base, the pin and no non-quota hold, and each handoff its
 * reports, attestation and snapshot; `close --finished` also needs the
 * HEAD on the base. `ruling add`, `overrule`, `rounds grant`, `retry`,
 * `back-up` and `close --unconverged` launch nothing and need no HEAD.
 * `task review` (dogfood-17 owner ruling 3) needs, in any state, the
 * lock, no held restore, the worktree check, the pin of its provider
 * (Codex) and no non-quota hold; it takes no grant, so its verdict never
 * goes to the waiver step, and it needs no HEAD on a base. `task ruling
 * add` (dogfood-18 owner ruling 1) needs exactly the lock and no held
 * restore, in any state: no worktree check, pin or hold check.
 */
export const allowed = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): Allowed | Refused =>
  Arr.match(
    Arr.flatMap(rulesFor(command), (rule) => rule(state, checks)),
    {
      onEmpty: () =>
        new Allowed({ waiverStep: isLaunch(command) && quotaHeld(checks) }),
      onNonEmpty: (reasons) => new Refused({ reasons }),
    },
  )

/** The prerequisites of one command, in the order they are reported. */
const rulesFor = (command: SessionCommand): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Status", () => []),
    Match.tag("SessionOpen", () => [
      lock,
      heldFor(command),
      stateIs(noneOpen),
      worktree,
      noNonQuotaHold,
    ]),
    Match.tag("Implement", () => [
      lock,
      heldFor(command),
      stateIs(Schema.is(OpenNoAttempt)),
      ...launch,
    ]),
    Match.tag("Review", () => [
      lock,
      heldFor(command),
      stateIs(reviewable),
      ...launch,
      ...handoff,
      reviewSnapshot,
    ]),
    Match.tag("Correct", () => [
      lock,
      heldFor(command),
      stateIs(awaitsCorrection),
      correctionsLeft,
      ...launch,
      ...handoff,
      onReviewedTree,
    ]),
    Match.tag("Reject", () => [lock, heldFor(command), stateIs(awaitsUsable)]),
    Match.tag("StepEnded", (ended) => [
      lock,
      heldFor(command),
      attestable(ended),
    ]),
    Match.tag("SessionClose", (close) => [
      lock,
      heldFor(command),
      ...closeRules(close),
    ]),
    Match.tag("AddRuling", (add) => [
      lock,
      heldFor(command),
      stateIs(openWithoutIncomplete),
      supersedable(add),
    ]),
    Match.tag("Overrule", (overrule) => [
      lock,
      heldFor(command),
      stateIs(awaitsCorrection),
      overrulable(overrule),
    ]),
    Match.tag("GrantRounds", (grant) => [
      lock,
      heldFor(command),
      stateIs(openWithoutIncomplete),
      exactLimit(grant),
    ]),
    Match.tag("Retry", () => [
      lock,
      heldFor(command),
      stateIs(retriable),
      attest,
      worktree,
      startKept,
    ]),
    Match.tag("BackUp", (backUp) => [
      inTurn([
        lock,
        ...backUpBeforeWorktree(backUp),
        worktree,
        treeKept(backUp),
      ]),
    ]),
    Match.tag("TaskReview", () => [
      lock,
      heldFor(command),
      worktree,
      pin,
      noNonQuotaHold,
    ]),
    Match.tag("AddTaskRuling", () => [lock, heldFor(command)]),
    Match.exhaustive,
  )

/**
 * `back-up`'s rules judged in turn before its worktree check (dogfood-8c
 * owner ruling 6), each reading only the log or the owner's options: the
 * hold, the state, the target and then `--attest` (owner finding F1 of
 * the correction).
 */
const backUpBeforeWorktree = (backUp: BackUp): ReadonlyArray<Rule> => [
  heldFor(backUp),
  stateIs(openWithoutIncomplete),
  isBackUpTarget(backUp),
  attest,
]

/**
 * The reasons the rules refuse `command` for in `state` before its
 * worktree check is judged, from the log and the owner's options alone
 * (owner findings F1 of dogfood-8c and of its correction): for `back-up`,
 * the first of its hold, state, target and `--attest` rules to refuse,
 * which decides the command whatever the check would find, so Program
 * reports it before running a check that could fail to run. None for
 * every other command, and none when those rules pass.
 */
export const logRefusals = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): ReadonlyArray<Refusal> =>
  Match.value(command).pipe(
    Match.tag("BackUp", (backUp) =>
      inTurn(backUpBeforeWorktree(backUp))(state, checks),
    ),
    Match.orElse(() => noRefusal),
  )

/**
 * The rules judged in turn (dogfood-8c owner ruling 6, review I3): the
 * reasons of the first rule that refuses, so a later rule is judged only
 * once every rule before it passes and each refusal stands alone; none
 * when every rule passes.
 */
const inTurn =
  (rules: ReadonlyArray<Rule>): Rule =>
  (state, checks) =>
    Arr.reduce(rules, noRefusal, (found, rule) =>
      Arr.isReadonlyArrayNonEmpty(found) ? found : rule(state, checks),
    )

/** No reason to refuse: where {@link inTurn} starts. */
const noRefusal: ReadonlyArray<Refusal> = []

/** Whether two back-up targets are the same: both the open, or the same attempt. */
const sameTarget = (one: BackUpTarget, other: BackUpTarget): boolean =>
  Match.valueTags(one, {
    BackUpToOpen: () => Schema.is(BackUpToOpen)(other),
    BackUpToAttempt: (to) =>
      Schema.is(BackUpToAttempt)(other) && other.opId === to.opId,
  })

/**
 * `back-up`: the target is one of the open session's back-up targets, the
 * open or a usable finished attempt on the current line (dogfood-8c owner
 * rulings 4 and 6), otherwise `NotABackUpTarget`. Nothing to judge with
 * no session open, where the state rule refuses.
 */
const isBackUpTarget =
  (backUp: BackUp): Rule =>
  (state) =>
    Option.match(openSessionOf(state), {
      onNone: () => [],
      onSome: (session) =>
        Arr.some(session.backUpTargets, (target) =>
          sameTarget(target, backUp.target),
        )
          ? []
          : [new NotABackUpTarget({ target: backUp.target })],
    })

/**
 * `back-up` needs its target's tree kept by ref, as the log's
 * `SnapshotKept` shows; Program passes it as `keptTarget` (dogfood-8c
 * owner ruling 5), otherwise `NoKeptTree`.
 */
const treeKept =
  (backUp: BackUp): Rule =>
  (_state, checks) =>
    Option.isSome(checks.keptTarget)
      ? []
      : [new NoKeptTree({ target: backUp.target })]

/**
 * The held request a rerun of `backUp` may run under (dogfood-8c owner
 * ruling 7): a back-up's with the same target and `keepCount`; its note is
 * neither compared nor recorded.
 */
const sameBackUp =
  (backUp: BackUp) =>
  (request: RestoreRequest): boolean =>
    Schema.is(BackUpRequested)(request) &&
    sameTarget(request.target, backUp.target) &&
    request.keepCount === backUp.keepCount

/** Whether a held request is a retry's. */
const isRetryRequest = (request: RestoreRequest): boolean =>
  Schema.is(RetryRequested)(request)

/** Whether a held request is a back-up's. */
const isBackUpRequest = (request: RestoreRequest): boolean =>
  Schema.is(BackUpRequested)(request)

/** Accepts every held request: `status` is never held. */
const anyRequest = (): boolean => true

/** Accepts no held request. */
const noRequest = (): boolean => false

/**
 * The held requests `command` may still run under (dogfood-8b owner
 * ruling 5): any for `status`; a retry's for `retry` and
 * `close --interrupted`; a back-up's for `close --abandoned`, and for
 * `back-up` only one with the same target and `keepCount` (dogfood-8c
 * owner ruling 7); none for every other command.
 */
const holdExemption = (
  command: SessionCommand,
): ((request: RestoreRequest) => boolean) =>
  Match.value(command).pipe(
    Match.tag("Status", () => anyRequest),
    Match.tag("Retry", () => isRetryRequest),
    Match.tag("BackUp", sameBackUp),
    Match.tag("SessionClose", (close) => closeExemption(close)),
    Match.orElse(() => noRequest),
  )

/** The held request a close may run under: a retry's for `--interrupted`, a back-up's for `--abandoned`. */
const closeExemption = (
  close: SessionClose,
): ((request: RestoreRequest) => boolean) =>
  Match.value(close.how).pipe(
    Match.when(CloseKinds.Interrupted, () => isRetryRequest),
    Match.when(CloseKinds.Abandoned, () => isBackUpRequest),
    Match.orElse(() => noRequest),
  )

/** The rule refusing `command` with `RestoreHeld` while a restore holds the session and does not exempt it. */
const heldFor =
  (command: SessionCommand): Rule =>
  (state) =>
    holdRefusals(command, state)

/**
 * The `RestoreHeld` refusing `command` in `state` (dogfood-8b owner
 * ruling 5): the held request's, unless the hold lets `command` run;
 * none when no restore holds the session or none is open. Decided from
 * the log alone, so Program asks it before any observation that could
 * fail first (owner finding F1).
 */
export const holdRefusals = (
  command: SessionCommand,
  state: SessionState,
): ReadonlyArray<RestoreHeld> => heldRefusals(state, holdExemption(command))

/** The `RestoreHeld` of the request holding the open session, unless `exempt` accepts it. */
const heldRefusals = (
  state: SessionState,
  exempt: (request: RestoreRequest) => boolean,
): ReadonlyArray<RestoreHeld> =>
  Option.match(
    Option.flatMap(openSessionOf(state), (session) => session.heldRestore),
    {
      onNone: () => [],
      onSome: (held) =>
        exempt(held.request)
          ? []
          : [new RestoreHeld({ request: held.request })],
    },
  )

/**
 * The refusal of a command outside {@link SessionCommand} while a restore
 * holds the open session (dogfood-8b owner ruling 5): `RestoreHeld`
 * naming the held request, whatever its kind; nothing when no restore
 * holds the session or none is open. `worktree create` asks it, so that
 * it names the hold rather than the worktree already recorded.
 */
export const restoreHeld = (state: SessionState): ReadonlyArray<RestoreHeld> =>
  heldRefusals(state, noRequest)

/**
 * The one ended attempt `retry` withdraws: in `Interrupted` with exactly
 * one incomplete attempt, which therefore has the owner's
 * `StepEndedByOwner`; none in any other state.
 */
export const retriedAttempt = (
  state: SessionState,
): Option.Option<SessionAttempt> =>
  Schema.is(Interrupted)(state) && Arr.length(state.incomplete) === 1
    ? Arr.head(state.incomplete)
    : Option.none()

/** `retry` runs in `Interrupted` with exactly one ended attempt (dogfood-8b owner ruling 7). */
const retriable = (state: SessionState): boolean =>
  Option.isSome(retriedAttempt(state))

/**
 * `retry` needs the ended attempt's start tree kept by ref, as the log's
 * `SnapshotKept(KeptAtStart)` shows; Program passes it as `keptStart`.
 * Nothing to judge when there is no attempt to retry, where the state
 * rule refuses.
 */
const startKept: Rule = (state, checks) =>
  Option.match(retriedAttempt(state), {
    onNone: () => [],
    onSome: (attempt) =>
      Option.isSome(checks.keptStart)
        ? []
        : [new NoKeptStart({ opId: attempt.intent.opId })],
  })

/**
 * `review` runs after a usable implement or correct, or again after a
 * review that asked for changes once one of its findings is overruled
 * (v0.2.0 design, "Closing after overrules").
 */
const reviewable = (state: SessionState): boolean =>
  awaitsReview(state) || awaitsReReview(state)

/**
 * The snapshot `review` needs: one that passes the raw checks after an
 * edit, and one on the reviewed tree when it reviews again after an
 * overrule, since nothing was edited in between.
 */
const reviewSnapshot: Rule = (state, checks) =>
  awaitsReReview(state)
    ? onReviewedTree(state, checks)
    : snapshotPasses(state, checks)

/**
 * `ruling add --supersedes`: the ruling it names was recorded in this
 * session and is not already superseded. Nothing to judge without
 * `--supersedes` or with no session open, where the state rule refuses.
 */
const supersedable =
  (add: AddRuling): Rule =>
  (state) =>
    Option.match(Option.product(openSessionOf(state), add.supersedes), {
      onNone: () => [],
      onSome: ([session, rulingId]) =>
        Option.match(rulingOf(session, rulingId), {
          onNone: () => [new RulingUnknown({ rulingId })],
          onSome: (ruling) =>
            Option.isSome(ruling.supersededBy)
              ? [new RulingSuperseded({ rulingId })]
              : [],
        }),
    })

/**
 * `overrule`: a qualified id names the review awaiting its handoff, else
 * `ReviewNotAwaited` alone, naming both reviews (dogfood-14 owner ruling
 * 6); then that review recorded the finding in its `FindingsRecorded`,
 * and the finding is not already overruled. Judged only while a review
 * that asked for changes awaits its handoff; in any other state the state
 * rule alone refuses, a qualified id included.
 */
const overrulable =
  (overrule: Overrule): Rule =>
  (state) =>
    Schema.is(AwaitingHandoff)(state) && awaitsCorrection(state)
      ? Option.match(
          Option.filter(overrule.reviewOpId, (named) => named !== state.opId),
          {
            onNone: () =>
              findingRefusals(state.session, state.opId, overrule.findingId),
            onSome: (named) => [
              new ReviewNotAwaited({
                reviewOpId: named,
                awaitedOpId: state.opId,
              }),
            ],
          },
        )
      : []

/** Why finding `findingId` of review `reviewOpId` may not be overruled; none when it may. */
const findingRefusals = (
  session: OpenSession,
  reviewOpId: OpId,
  findingId: string,
): ReadonlyArray<Refusal> =>
  Option.isNone(recordedFinding(session, reviewOpId, findingId))
    ? [new FindingNotRecorded({ findingId })]
    : isOverruled(session, reviewOpId, findingId)
      ? [new FindingOverruledAlready({ findingId })]
      : []

/**
 * `rounds grant`: the raised correction limit, {@link maxCorrections}
 * plus the session's granted rounds plus the grant's count, stays within
 * `Number.MAX_SAFE_INTEGER`, so every limit the log can fold to is exact.
 * It compares the count with the room left, a difference of safe
 * integers, so the comparison is exact too. Nothing to judge with no
 * session open, where the state rule refuses.
 */
const exactLimit =
  (grant: GrantRounds): Rule =>
  (state) =>
    Option.match(openSessionOf(state), {
      onNone: () => [],
      onSome: (session) =>
        grant.count > Number.MAX_SAFE_INTEGER - correctionLimit(session)
          ? [
              new RoundsLimitUnsafe({
                granted: roundsGrantedIn(session),
                count: grant.count,
              }),
            ]
          : [],
    })

/** `step-ended`'s own rule; see `stepEndedRefusals`. */
const attestable =
  (ended: StepEnded): Rule =>
  (state) =>
    stepEndedRefusals(ended, state)

/**
 * The close rules for one kind of close. `--unconverged` (v0.2.0 design,
 * "The correction limit") needs a review that asked for changes awaiting
 * its handoff with not every recorded finding overruled, and the
 * session's corrections at its limit; like `--abandoned` it needs no
 * attestation and no HEAD.
 */
const closeRules = (close: SessionClose): ReadonlyArray<Rule> =>
  Match.value(close.how).pipe(
    Match.when(CloseKinds.Abandoned, () => [stateIs(openWithoutIncomplete)]),
    Match.when(CloseKinds.Interrupted, () => [stateIs(Schema.is(Interrupted))]),
    Match.when(CloseKinds.Finished, () => [
      stateIs(awaitsClose),
      attest,
      headOnBase,
      onReviewedTree,
    ]),
    Match.when(CloseKinds.Unconverged, () => [
      stateIs(awaitsUnconverged),
      correctionsReached,
    ]),
    Match.exhaustive,
  )

/** Whether the command launches a client. */
const isLaunch = (command: SessionCommand): boolean =>
  Match.value(command).pipe(
    Match.tag("Implement", "Review", "Correct", () => true),
    Match.orElse(() => false),
  )

/** Whether a quota hold of the launched provider is in place. */
const quotaHeld = (checks: CommandChecks): boolean =>
  Arr.some(
    checks.holds,
    (hold) => Schema.is(Quota)(hold) && blocks(hold, checks.provider),
  )

/** A rule that holds when `fact` does, and otherwise refuses with `reason`. */
const requires =
  (
    fact: (checks: CommandChecks) => boolean,
    reason: (checks: CommandChecks) => Refusal,
  ): Rule =>
  (_state, checks) =>
    fact(checks) ? [] : [reason(checks)]

const lock = requires(
  (checks) => checks.lockHeld,
  () => new LockNotHeld(),
)
const worktree = requires(
  (checks) => checks.worktreeCheckPassed,
  () => new WorktreeCheckFailed(),
)
const pin = requires(
  (checks) => checks.pinMatches,
  (checks) => new PinMismatch({ provider: checks.provider }),
)
const reports = requires(
  (checks) => checks.reportsIntact,
  () => new ReportsNotIntact(),
)
const attest = requires(
  (checks) => checks.attested,
  () => new NotAttested(),
)

/** Refuses with each hold that is not a quota hold. */
const noNonQuotaHold: Rule = (_state, checks) =>
  Arr.map(
    Arr.filter(checks.holds, (hold) => !Schema.is(Quota)(hold)),
    heldBy,
  )

/** Refuses with each hold that blocks the provider, except its own quota hold. */
const launchHolds: Rule = (_state, checks) =>
  Arr.map(
    Arr.filter(
      checks.holds,
      (hold) => blocks(hold, checks.provider) && !Schema.is(Quota)(hold),
    ),
    heldBy,
  )

/** The refusal naming one blocking hold. */
const heldBy = (hold: Hold): Refusal => new HeldBy({ hold })

/**
 * Refuses a HEAD that was read and is not the open session's base (owner
 * ruling of 2026-11-23): the launches and `close --finished` use it, the
 * owner's exits never do. See `movedHead`.
 */
const headOnBase: Rule = (state, checks) =>
  Option.toArray(movedHead(state, checks.head))

/** What every launch needs besides the lock and the state. */
const launch: ReadonlyArray<Rule> = [worktree, headOnBase, pin, launchHolds]

/** What every launch after an attempt needs: its reports and the owner's attestation. */
const handoff: ReadonlyArray<Rule> = [reports, attest]

/** Refuses with the state unless `accepts` it. */
const stateIs =
  (accepts: (state: SessionState) => boolean): Rule =>
  (state) =>
    accepts(state) ? [] : [new WrongState({ state })]

/** Refuses once the session has used its corrections, up to its {@link correctionLimit}. */
const correctionsLeft: Rule = (state) =>
  Option.match(Option.filter(openSessionOf(state), usedEveryCorrection), {
    onNone: () => [],
    onSome: (session) => [
      new CorrectionsExhausted({
        corrections: session.corrections,
        limit: correctionLimit(session),
      }),
    ],
  })

/**
 * `close --unconverged`: refuses while the session's corrections are
 * below its {@link correctionLimit}. Nothing to judge with no session
 * open, where the state rule alone refuses.
 */
const correctionsReached: Rule = (state) =>
  Option.match(
    Option.filter(
      openSessionOf(state),
      (session) => !usedEveryCorrection(session),
    ),
    {
      onNone: () => [],
      onSome: (session) => [
        new CorrectionsRemain({
          corrections: session.corrections,
          limit: correctionLimit(session),
        }),
      ],
    },
  )

/** Whether the session launched its last allowed correction, counting its grants. */
const usedEveryCorrection = (session: OpenSession): boolean =>
  session.corrections >= correctionLimit(session)

/** A snapshot was taken and passed the raw checks. */
const snapshotPasses: Rule = (_state, checks) =>
  Option.exists(checks.snapshot, (snapshot) => snapshot.passedRawChecks)
    ? []
    : [new SnapshotRefused()]

/**
 * The snapshot passed the raw checks and equals the tree the review was
 * given. With no session open the state rule alone refuses.
 */
const onReviewedTree: Rule = (state, checks) =>
  Option.match(openSessionOf(state), {
    onNone: () => [],
    onSome: (session) =>
      Option.match(
        Option.filter(checks.snapshot, (snapshot) => snapshot.passedRawChecks),
        {
          onNone: () => [new SnapshotRefused()],
          onSome: (snapshot) => sameTree(session.reviewedTree, snapshot.tree),
        },
      ),
  })

/** Refuses when `current` is not the reviewed tree. */
const sameTree = (
  reviewed: Option.Option<Revision>,
  current: Revision,
): ReadonlyArray<Refusal> =>
  Option.contains(reviewed, current)
    ? []
    : [new TreeChanged({ reviewed, current })]
