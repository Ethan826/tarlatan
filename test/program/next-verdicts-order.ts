// The all-lines oracle's reference for the three lines dogfood-28 changes
// (next-verdicts-fixtures.ts; ruling 7, F9 of review mxf1oz94-b5wl3p),
// written here apart from `next`'s own judging so the oracle stays
// independent of it. The first phase: the hold and what the log alone
// refuses for the commands that judge the log before observing anything,
// and the hold alone for `task review` (ruling 3). A Codex `review` whose
// log phase passes, and `task review`: the review pin before the rules,
// then the Codex home and login after them, as `requireLogin` (the task
// review's own check) judges them (rulings 2 and 3). `close --finished`:
// the first check with no HEAD, then, once it passes, HEAD as status's
// reader reads it (ruling 4).
import {
  Array as Arr,
  Boolean as Bool,
  Effect,
  Match,
  Option,
  Schema,
} from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import { memberName } from "../../src/domain/member-name.ts"
import {
  type JudgedCommand,
  NextRefused,
  type NextVerdict,
} from "../../src/domain/next.ts"
import {
  CloseKinds,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../../src/domain/worktree-errors.ts"
import {
  PinUnverified,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import { codexPinTrust } from "../../src/features/codex-home.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import {
  holdRefusals,
  logRefusals,
} from "../../src/features/command-rules-restore.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { requireLogin } from "../../src/program/task-review-checks.ts"

/** What one line's reference verdict is judged over. */
export interface Ordered {
  readonly context: StatusContext
  /** The state directory, which holds the Codex home. */
  readonly stateDir: string
  readonly state: SessionState
  readonly line: JudgedCommand
  /** The checks of the line's first check. */
  readonly checks: CommandChecks
  /** Whether the line's first phase refused, so `checks` are presumed. */
  readonly firstPhase: boolean
}

/** Whether a command is `close --finished`. */
export const isFinishedClose = (command: SessionCommand): boolean =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/**
 * Whether the command's first phase refuses it on `presumed`: the hold or
 * what the log alone refuses for `implement`, `correct`, `review` and
 * `close --finished`; the hold alone for `task review`.
 */
export const firstPhaseRefuses = (
  command: SessionCommand,
  state: SessionState,
  presumed: CommandChecks,
): boolean => {
  const held = Arr.isReadonlyArrayNonEmpty(holdRefusals(command, state))
  const fromLog = Arr.isReadonlyArrayNonEmpty(
    logRefusals(command, state, presumed),
  )
  const judgesLogFirst = Match.value(command).pipe(
    Match.tag("Implement", "Correct", "Review", () => true),
    Match.tag("SessionClose", (close) => close.how === CloseKinds.Finished),
    Match.orElse(() => false),
  )
  return Schema.is(TaskReview)(command)
    ? held
    : judgesLogFirst && (held || fromLog)
}

/** Refused with the one tag `tag`. */
const refusedWith = (tag: string): NextVerdict =>
  new NextRefused({ refusals: [tag] })

/** The failures the home and login check names by tag. */
const loginFailures = [CodexHomeRefused, CodexLoginMissing]

/** The failures a HEAD read names by tag. */
const headFailures = [GitCommandFailed, GitOutputUndecodable]

/**
 * The reference verdict of `ordered`'s line in its command's order,
 * `shown` giving the rules' verdict on a set of checks.
 */
export const orderedVerdict = (
  ordered: Ordered,
  shown: (checks: CommandChecks) => NextVerdict,
): Effect.Effect<NextVerdict> => {
  const rules = shown(ordered.checks)
  return Match.value(ordered.line.command).pipe(
    Match.when(isFinishedClose, () =>
      afterRules(rules, () => headStep(ordered, shown, rules)),
    ),
    Match.when(judgesCodexReviewer(ordered), () =>
      pinStep(
        ordered.context,
        afterRules(rules, () => loginStep(ordered.stateDir, rules)),
      ),
    ),
    Match.orElse(() => Effect.succeed(rules)),
  )
}

/**
 * Whether the line judges a Codex reviewer's own checks: `task review`
 * always, `review` with Codex as its client once its log phase passed.
 */
const judgesCodexReviewer =
  (ordered: Ordered) =>
  (command: SessionCommand): boolean =>
    Match.value(command).pipe(
      Match.tag("TaskReview", () => true),
      Match.tag("Review", () => codexReviewing(ordered)),
      Match.orElse(() => false),
    )

/** Whether `review`'s log phase passed and its client is Codex. */
const codexReviewing = (ordered: Ordered): boolean =>
  !ordered.firstPhase && reviewerOf(ordered.line) === Clients.Codex

/** The `review` line's client: the schedule's, else Codex. */
const reviewerOf = (line: JudgedCommand) =>
  Option.getOrElse(
    Option.map(line.scheduled, (scheduled) => scheduled.client),
    () => Clients.Codex,
  )

/** `rules` when they refuse; otherwise what `next` gives. */
const afterRules = (
  rules: NextVerdict,
  next: () => Effect.Effect<NextVerdict>,
): Effect.Effect<NextVerdict> =>
  Match.valueTags(rules, {
    NextRefused: (refused) => Effect.succeed<NextVerdict>(refused),
    NextAllowed: next,
    NextAllowedWithWaive: next,
  })

/**
 * `CodexPinUnverified` alone when the review pin's trust is unverified
 * (dogfood-29 ruling 4), else `then`.
 */
const pinStep = (
  context: StatusContext,
  then: Effect.Effect<NextVerdict>,
): Effect.Effect<NextVerdict> =>
  Bool.match(
    Schema.is(PinUnverified)(
      codexPinTrust(context.settings, verifiedReviewProfile.codexVersion),
    ),
    {
      onTrue: () => Effect.succeed(refusedWith("CodexPinUnverified")),
      onFalse: () => then,
    },
  )

/** The home and login as `requireLogin` judges them, else `rules`. */
const loginStep = (stateDir: string, rules: NextVerdict) =>
  Effect.match(requireLogin(stateDir), {
    onFailure: (failure) => refusedWith(memberName(loginFailures, failure)),
    onSuccess: () => rules,
  })

/**
 * HEAD as status's reader reads it, judged with the first check's checks;
 * `rules` with no reader or no session.
 */
const headStep = (
  ordered: Ordered,
  shown: (checks: CommandChecks) => NextVerdict,
  rules: NextVerdict,
): Effect.Effect<NextVerdict> => {
  const reading = Option.product(
    ordered.context.capabilities.readSessionHead,
    openSessionOf(ordered.state),
  )
  return Option.match(reading, {
    onNone: () => Effect.succeed(rules),
    onSome: ([read, session]) =>
      Effect.match(read(session.opened.worktree), {
        onFailure: (failure) => refusedWith(memberName(headFailures, failure)),
        onSuccess: (head) =>
          shown({ ...ordered.checks, head: Option.some(head) }),
      }),
  })
}
