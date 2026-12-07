// The Program call for each command that runs over `production`, its
// result printed as JSON. The commands are matched in three groups (setup,
// attempts, the owner's rulings) so each match stays short; it stands apart
// from cli.ts, which chooses the construction a command runs over.
import { Match, Option } from "effect"
import {
  BackedUp,
  FindingOverruled,
  HandoffRejected,
  RoundsGranted,
  RulingAdded,
  SessionOpened,
  StepRetried,
  WorktreeCreated,
} from "../domain/events.ts"
import { AttemptRecorded } from "../program/attempt.ts"
import { backUp } from "../program/back-up.ts"
import { correct } from "../program/correct.ts"
import { closeFinished, reject } from "../program/handoff.ts"
import { FinishedClose } from "../program/close-batch.ts"
import { implement } from "../program/implement.ts"
import { type Production } from "../program/production.ts"
import { retry } from "../program/retry.ts"
import { review } from "../program/review.ts"
import { grantRounds } from "../program/rounds.ts"
import { addRuling, overrule } from "../program/rulings.ts"
import { openSession } from "../program/session-open.ts"
import { createRecordedWorktree } from "../program/worktree-command.ts"
import type {
  CreateWorktree,
  FinishSession,
  GrantRoundsCommand,
  OpenSession,
  OverruleFinding,
  RecordRuling,
  RejectHandoff,
  RunBackUp,
  RunCorrect,
  RunImplement,
  RunReview,
  RunRetry,
} from "./cli-arguments.ts"
import { printed } from "./cli-print.ts"

/** The commands that run over `production`. */
export type ProductionCommand = SetupCommand | AttemptCommand | RulingCommand

/** The commands that prepare a session: `worktree create`, `session open`. */
export type SetupCommand = CreateWorktree | OpenSession

/** The commands that run a client or hand off its work. */
export type AttemptCommand =
  RunImplement | RunReview | RunCorrect | RejectHandoff | FinishSession

/** The owner's rulings and recoveries. */
export type RulingCommand =
  RecordRuling | OverruleFinding | GrantRoundsCommand | RunRetry | RunBackUp

/**
 * Whether `command` was given `--follow`, passed to Program's builder,
 * which chooses `show` by it (dogfood-19 owner ruling 2): a launch's flag
 * as parsed, false for every command that takes none.
 */
export const followOf = (command: ProductionCommand): boolean =>
  Match.value(command).pipe(
    Match.tag("RunImplement", "RunReview", "RunCorrect", launchFollows),
    Match.orElse(() => false),
  )

/**
 * The Program call for one command that runs over `production`, its result
 * printed as JSON: the setup commands here, the rest in the groups below.
 */
export const run = (command: ProductionCommand) => (env: Production) =>
  Match.value(command).pipe(
    Match.tag("CreateWorktree", () => worktreeCreated(env)),
    Match.tag("OpenSession", (open) =>
      printed(SessionOpened, openSession(env.context, open)),
    ),
    Match.orElse((rest) => runAttempt(rest)(env)),
  )

/** `worktree create` over the recorded target, its result printed as JSON. */
const worktreeCreated = (env: Production) =>
  printed(
    WorktreeCreated,
    createRecordedWorktree(
      {
        log: env.context.capabilities.log,
        lock: env.context.capabilities.lock,
        create: env.worktree.createWorktree,
      },
      {
        ownerCheckout: env.target.ownerCheckout,
        ...env.target.supervisor,
        start: Option.none(),
      },
    ),
  )

/** The attempt commands, then the rulings, over `production`. */
const runAttempt =
  (command: AttemptCommand | RulingCommand) => (env: Production) =>
    Match.value(command).pipe(
      Match.tag("RunImplement", (options) =>
        printed(AttemptRecorded, implement(env.context, options)),
      ),
      Match.tag("RunReview", (options) =>
        printed(AttemptRecorded, review(env.context, options)),
      ),
      Match.tag("RunCorrect", (options) =>
        printed(AttemptRecorded, correct(env.context, options)),
      ),
      Match.tag("RejectHandoff", (options) =>
        printed(HandoffRejected, reject(env.context, options)),
      ),
      Match.tag("FinishSession", (finish) =>
        printed(FinishedClose, closeFinished(env.context, finish)),
      ),
      Match.orElse((rest) => runRuling(rest)(env)),
    )

/** The owner's rulings and recoveries over `production`. */
const runRuling = (command: RulingCommand) => (env: Production) =>
  Match.value(command).pipe(
    Match.tag("RecordRuling", (ruling) =>
      printed(RulingAdded, addRuling(env.context, ruling)),
    ),
    Match.tag("OverruleFinding", (finding) =>
      printed(FindingOverruled, overrule(env.context, finding)),
    ),
    Match.tag("GrantRoundsCommand", (grant) =>
      printed(RoundsGranted, grantRounds(env.context, grant)),
    ),
    Match.tag("RunRetry", (options) =>
      printed(StepRetried, retry(env.context, options)),
    ),
    Match.tag("RunBackUp", (options) =>
      printed(BackedUp, backUp(env.context, options)),
    ),
    Match.exhaustive,
  )

/** A launch's `--follow` as parsed. */
const launchFollows = (launch: { readonly follow: boolean }) => launch.follow
