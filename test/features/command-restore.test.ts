// The restore hold and `retry`'s rules (v0.2.0 design, "Retry",
// "Back-up"; dogfood-8b owner rulings 5 and 7). A held back-up is
// hand-built in `AwaitingHandoff`, where every command would otherwise
// run, so each refusal names `RestoreHeld` and not only the state; a held
// retry in `Interrupted` refuses every command but the rerun and
// `close --interrupted`, again naming `RestoreHeld`, `back-up` among them
// (dogfood-8c: a held back-up lets only its own rerun, with the same
// target and keep-count, and `close --abandoned` run). `retry` is refused
// outside `Interrupted`, with a failing worktree check, without
// `--attest` and with no kept start tree, each on its own.
import { describe, it, expect } from "@effect/vitest"
import {
  changesAsked,
  decide,
  ok,
  interrupted,
  refusals,
} from "./command-fixtures.ts"
import {
  backUpRequested,
  toAttempt,
  backUpIncomplete,
  backUpUnverified,
  backedUp,
  retryRequested,
  retryIncomplete,
  retryUnverified,
  stepRetried,
} from "./line-requests.ts"
import { Array as Arr, Option, Schema } from "effect"
import { foldSession } from "../../src/features/session.ts"
import {
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
} from "../../src/domain/session-state.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import {
  CloseKinds,
  Review,
  Implement,
  type SessionCommand,
  SessionOpen,
  Correct,
  Reject,
  StepEnded,
  SessionClose,
  type CloseKind,
} from "../../src/domain/session.ts"
import {
  Retry,
  BackUp,
  AddRuling,
  Overrule,
  GrantRounds,
  TaskReview,
  AddTaskRuling,
  LogChange,
  RunCheck,
  WaiveCheck,
} from "../../src/domain/session-commands.ts"
import { opId } from "./session-fixtures.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { GrantId } from "../../src/domain/ids.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { withKept } from "./command-restore-fixtures.ts"

/**
 * The rerun of the held back-up of the fixtures: the same target, attempt 1,
 * and the same keep-count.
 */
const backUpRerun = new BackUp({ target: toAttempt(1), keepCount: false })

/** Every session command but `status`. */
const commands: ReadonlyArray<SessionCommand> = [
  new SessionOpen(),
  new Implement(),
  new Review(),
  new Correct(),
  new Reject(),
  new StepEnded({ opId: opId(1), grantId: GrantId.make("g-1") }),
  new AddRuling({ supersedes: Option.none() }),
  new Overrule({ findingId: "F1", reviewOpId: Option.none() }),
  new GrantRounds({ count: 1 }),
  new Retry(),
  backUpRerun,
  new BackUp({ target: toAttempt(2), keepCount: false }),
  new BackUp({ target: toAttempt(1), keepCount: true }),
  new SessionClose({ how: CloseKinds.Finished }),
  new SessionClose({ how: CloseKinds.Unconverged }),
  new SessionClose({ how: CloseKinds.Interrupted }),
  new SessionClose({ how: CloseKinds.Abandoned }),
  new TaskReview(),
  new AddTaskRuling(),
  new LogChange(),
  new RunCheck({ again: false }),
  new RunCheck({ again: true }),
  new WaiveCheck(),
]

/** The `RestoreHeld` reasons among those `command` is refused for in `log`. */
const heldReasons = (
  command: SessionCommand,
  log: ReadonlyArray<ProjectEvent>,
) => Arr.filter(refusals(command, log, withKept), Schema.is(RestoreHeld))

/** Whether `command` is `session close --<how>`. */
const isClose = (command: SessionCommand, how: CloseKind) =>
  Schema.is(SessionClose)(command) && command.how === how

/** Every pair of a log and a command. */
const pairs = (logs: ReadonlyArray<ReadonlyArray<ProjectEvent>>) =>
  Arr.flatMap(logs, (log) => Arr.map(commands, (command) => ({ log, command })))

/** The request the log holds the session by. */
const heldRequest = (log: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(openSessionOf(foldSession(log).state), (session) =>
    Option.map(session.heldRestore, (held) => held.request),
  )

describe("a held back-up", () => {
  const heldLogs = {
    "no result": [...changesAsked, backUpRequested(toAttempt(1))],
    incomplete: [
      ...changesAsked,
      backUpRequested(toAttempt(1)),
      backUpIncomplete(toAttempt(1)),
    ],
    unverified: [
      ...changesAsked,
      backUpRequested(toAttempt(1)),
      backUpUnverified(toAttempt(1)),
    ],
  }

  it(
    "keeps the state AwaitingHandoff and " + "holds the session by its request",
    () => {
      Arr.forEach(Object.values(heldLogs), (log) => {
        expect(foldSession(log).state).toBeInstanceOf(AwaitingHandoff)
        expect(heldRequest(log)).toEqual(
          Option.some(backUpRequested(toAttempt(1))),
        )
      })
    },
  )

  it(
    "refuses every command but the matching rerun and close --abandoned " +
      "with RestoreHeld among the reasons",
    () => {
      const held = new RestoreHeld({ request: backUpRequested(toAttempt(1)) })
      Arr.forEach(pairs(Object.values(heldLogs)), ({ log, command }) => {
        if (isClose(command, CloseKinds.Abandoned) || command === backUpRerun)
          expect(decide(command, log, withKept)).toEqual(ok)
        else expect(heldReasons(command, log)).toEqual([held])
      })
    },
  )

  it("is released by BackedUp, which returns the session to the target", () => {
    const log = [...heldLogs.incomplete, backedUp(toAttempt(1))]
    expect(heldRequest(log)).toEqual(Option.none())
    expect(foldSession(log).state).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: opId(1),
    })
    expect(heldReasons(new Review(), log)).toEqual([])
  })
})

describe("a held retry", () => {
  const heldLogs = {
    "no result": [...interrupted, retryRequested(1)],
    incomplete: [...interrupted, retryRequested(1), retryIncomplete(1)],
    unverified: [...interrupted, retryRequested(1), retryUnverified(1)],
  }

  it(
    "keeps the state Interrupted and holds the session by its request " +
      "with its last result",
    () => {
      expect(foldSession(heldLogs.incomplete).state).toBeInstanceOf(Interrupted)
      expect(
        Option.flatMap(
          openSessionOf(foldSession(heldLogs.incomplete).state),
          (session) => session.heldRestore,
        ),
      ).toEqual(
        Option.some({
          request: retryRequested(1),
          last: Option.some(retryIncomplete(1)),
        }),
      )
    },
  )

  it(
    "allows only the rerun and close --interrupted; every other command " +
      "names RestoreHeld, close --abandoned too",
    () => {
      const held = new RestoreHeld({ request: retryRequested(1) })
      Arr.forEach(pairs(Object.values(heldLogs)), ({ log, command }) => {
        if (
          Schema.is(Retry)(command) ||
          isClose(command, CloseKinds.Interrupted)
        )
          expect(decide(command, log, withKept)).toEqual(ok)
        else expect(heldReasons(command, log)).toEqual([held])
      })
    },
  )

  it(
    "is released by StepRetried, after which the session is open with no " +
      "attempt and implement runs",
    () => {
      const released = [...heldLogs.incomplete, stepRetried(1)]
      expect(heldRequest(released)).toEqual(Option.none())
      expect(foldSession(released).state).toBeInstanceOf(OpenNoAttempt)
      expect(decide(new Implement(), released)).toEqual(ok)
    },
  )
})
