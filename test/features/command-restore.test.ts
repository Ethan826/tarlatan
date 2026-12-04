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
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import { type ProjectEvent, SnapshotKept } from "../../src/domain/events.ts"
import { GrantId } from "../../src/domain/ids.ts"
import { KeptAtStart } from "../../src/domain/kept-snapshots.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  AddRuling,
  AddTaskRuling,
  BackUp,
  type CloseKind,
  CloseKinds,
  Correct,
  GrantRounds,
  Implement,
  Overrule,
  Reject,
  Retry,
  Review,
  SessionClose,
  type SessionCommand,
  SessionOpen,
  StepEnded,
  TaskReview,
} from "../../src/domain/session.ts"
import {
  type CommandChecks,
  NoKeptStart,
  NotAttested,
  RestoreHeld,
  WorktreeCheckFailed,
  WrongState,
} from "../../src/features/command-rules.ts"
import {
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
} from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  changesAsked,
  decide,
  good,
  implemented,
  interrupted,
  ok,
  refusals,
  states,
  wrongState,
} from "./command-fixtures.ts"
import {
  backedUp,
  backUpIncomplete,
  backUpRequested,
  backUpUnverified,
  retryIncomplete,
  retryRequested,
  retryUnverified,
  stepRetried,
  toAttempt,
} from "./line-fixtures.ts"
import {
  endedByOwner,
  hash,
  intended,
  opId,
  sessionId,
  treeA,
} from "./session-fixtures.ts"

/** The start tree of attempt 1, kept by ref. */
const keptStart = new SnapshotKept({
  sessionId,
  point: new KeptAtStart({ opId: opId(1) }),
  tree: treeA,
  ref: "refs/tarlatan/s-1/op-1/start",
  excludeDigest: hash,
})

/** Every check met, with attempt 1's start tree kept, and a back-up's target tree kept too. */
const withKept: CommandChecks = {
  ...good,
  keptStart: Option.some(keptStart),
  keptTarget: Option.some(keptStart),
}

/** The rerun of the held back-up of the fixtures: the same target, attempt 1, and the same keep-count. */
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

  it("keeps the state AwaitingHandoff and holds the session by its request", () => {
    Arr.forEach(Object.values(heldLogs), (log) => {
      expect(foldSession(log).state).toBeInstanceOf(AwaitingHandoff)
      expect(heldRequest(log)).toEqual(
        Option.some(backUpRequested(toAttempt(1))),
      )
    })
  })

  it("refuses every command but the matching rerun and close --abandoned with RestoreHeld among the reasons", () => {
    const held = new RestoreHeld({ request: backUpRequested(toAttempt(1)) })
    Arr.forEach(pairs(Object.values(heldLogs)), ({ log, command }) => {
      if (isClose(command, CloseKinds.Abandoned) || command === backUpRerun)
        expect(decide(command, log, withKept)).toEqual(ok)
      else expect(heldReasons(command, log)).toEqual([held])
    })
  })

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

  it("keeps the state Interrupted and holds the session by its request with its last result", () => {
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
  })

  it("allows only the rerun and close --interrupted; every other command names RestoreHeld, close --abandoned too", () => {
    const held = new RestoreHeld({ request: retryRequested(1) })
    Arr.forEach(pairs(Object.values(heldLogs)), ({ log, command }) => {
      if (Schema.is(Retry)(command) || isClose(command, CloseKinds.Interrupted))
        expect(decide(command, log, withKept)).toEqual(ok)
      else expect(heldReasons(command, log)).toEqual([held])
    })
  })

  it("is released by StepRetried, after which the session is open with no attempt and implement runs", () => {
    const released = [...heldLogs.incomplete, stepRetried(1)]
    expect(heldRequest(released)).toEqual(Option.none())
    expect(foldSession(released).state).toBeInstanceOf(OpenNoAttempt)
    expect(decide(new Implement(), released)).toEqual(ok)
  })
})

describe("retry's rules", () => {
  it("is allowed in Interrupted with one ended attempt, attested, the worktree check passing and its start tree kept", () => {
    expect(decide(new Retry(), interrupted, withKept)).toEqual(ok)
  })

  it("is refused in every other state of the matrix", () => {
    Arr.forEach(Object.entries(states), ([name, log]) => {
      if (name !== "owner-ended")
        expect(
          Arr.some(refusals(new Retry(), log, withKept), Schema.is(WrongState)),
        ).toBe(true)
    })
    expect(refusals(new Retry(), implemented, withKept)).toEqual([
      wrongState(implemented),
    ])
  })

  it("is refused with two ended attempts", () => {
    const twoEnded = [
      ...interrupted,
      intended(2, Roles.Reviewer),
      endedByOwner(2),
    ]
    expect(foldSession(twoEnded).state).toBeInstanceOf(Interrupted)
    expect(refusals(new Retry(), twoEnded, withKept)).toEqual([
      wrongState(twoEnded),
    ])
  })

  it("is refused with a failing worktree check, without --attest, and with no kept start tree, each alone", () => {
    expect(
      refusals(new Retry(), interrupted, {
        ...withKept,
        worktreeCheckPassed: false,
      }),
    ).toEqual([new WorktreeCheckFailed()])
    expect(
      refusals(new Retry(), interrupted, { ...withKept, attested: false }),
    ).toEqual([new NotAttested()])
    expect(refusals(new Retry(), interrupted, good)).toEqual([
      new NoKeptStart({ opId: opId(1) }),
    ])
  })

  it("is refused while a back-up holds the session", () => {
    const held = [...changesAsked, backUpRequested(toAttempt(1))]
    expect(refusals(new Retry(), held, withKept)).toContainEqual(
      new RestoreHeld({ request: backUpRequested(toAttempt(1)) }),
    )
  })
})
