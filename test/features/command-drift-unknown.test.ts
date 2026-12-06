// A current tree never kept (dogfood-22 owner rulings 4 to 6): at the open
// (no `KeptAtOpen`) and at an end (no `KeptAtEnd`), `implement`, `review`,
// `correct`, `close --finished` and `change` are refused with
// `CurrentTreeUnknown`, which the log alone gives (`logRefusals`) only once
// the command's state rule passes; `back-up` and `retry` never get it.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  CloseKinds,
  Correct,
  Implement,
  Review,
  SessionClose,
  type SessionCommand,
} from "../../src/domain/session.ts"
import {
  BackUp,
  BackUpToOpen,
  LogChange,
  Retry,
} from "../../src/domain/session-commands.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { SnapshotAwaited } from "../../src/features/command-checks.ts"
import {
  CurrentTreeUnknown,
  currentTreeUnknownNext,
} from "../../src/features/command-refusals-drift.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  approved,
  finished,
  intended,
  launched,
  opened,
  treeB,
} from "./session-fixtures.ts"
import {
  codex,
  good,
  implementCrashed,
  interrupted,
  keptOnTreeA,
  notAttested,
  observed,
  openedKept,
  refusals,
  wrongState,
} from "./command-fixtures.ts"

const unknown = new CurrentTreeUnknown({ next: currentTreeUnknownNext })

/** A usable implementation whose end was never kept. */
const noEnd = [
  ...openedKept,
  intended(1),
  launched(1),
  finished(1, new Success()),
]

/** A review of `noEnd` that finished with `outcome`. */
const reviewedNoEnd = (outcome: Success | ChangesRequested) => [
  ...noEnd,
  approved(1, Roles.Reviewer),
  intended(2, Roles.Reviewer),
  finished(2, outcome),
]

/**
 * One command in its own state with the tree that would be current unkept,
 * and whether the command takes `--attest`.
 */
type UnknownCase = readonly [
  string,
  SessionCommand,
  ReadonlyArray<ProjectEvent>,
  boolean,
]

const unknownCases: ReadonlyArray<UnknownCase> = [
  ["implement (no KeptAtOpen)", new Implement(), [opened()], false],
  ["change at the open", new LogChange(), [opened()], false],
  ["review (no KeptAtEnd)", new Review(), noEnd, true],
  ["change at an end", new LogChange(), noEnd, false],
  ["correct", new Correct(), reviewedNoEnd(new ChangesRequested()), true],
  [
    "close --finished",
    new SessionClose({ how: CloseKinds.Finished }),
    reviewedNoEnd(new Success()),
    true,
  ],
]

describe("CurrentTreeUnknown", () => {
  it.each(unknownCases)(
    "refuses %s from the log alone",
    (_name, command, log) => {
      const state = foldSession(log).state
      expect(logRefusals(command, state, good)).toEqual([unknown])
      const awaited = { ...codex, snapshot: new SnapshotAwaited() }
      expect(refusals(command, log, awaited)).toContainEqual(unknown)
    },
  )

  it.each(unknownCases)(
    "names it beside a missing --attest for %s",
    (_name, command, log, takesAttest) => {
      const reasons = refusals(command, log, { ...good, attested: false })
      expect(reasons).toContainEqual(unknown)
      if (takesAttest) expect(reasons).toContainEqual(notAttested)
      else expect(reasons).not.toContainEqual(notAttested)
    },
  )

  it("is not given by the log when the command's state rule fails", () => {
    const state = foldSession(noEnd).state
    expect(logRefusals(new Implement(), state, good)).toEqual([])
    expect(logRefusals(new Correct(), state, good)).toEqual([])
    const opening = foldSession([opened()]).state
    expect(logRefusals(new Review(), opening, good)).toEqual([])
  })

  it(
    "leaves change's state rule to the log too: WrongState before any " +
      "worktree check (correction finding 2)",
    () => {
      const unchecked = { ...good, worktreeCheckPassed: false }
      for (const log of [[], implementCrashed, interrupted]) {
        const state = foldSession(log).state
        expect(logRefusals(new LogChange(), state, unchecked)).toEqual([
          wrongState(log),
        ])
      }
      const kept = foldSession(openedKept).state
      expect(logRefusals(new LogChange(), kept, unchecked)).toEqual([])
    },
  )

  it("is never given to back-up or retry, nor refuses them", () => {
    const toOpen = new BackUp({ target: new BackUpToOpen(), keepCount: false })
    const state = foldSession(noEnd).state
    expect(logRefusals(toOpen, state, good)).toEqual([])
    expect(logRefusals(new Retry(), state, good)).toEqual([])
    const withTarget = {
      ...good,
      keptTarget: Option.some(keptOnTreeA(new KeptAtOpen())),
      snapshot: observed(treeB),
    }
    expect(refusals(toOpen, noEnd, withTarget)).toEqual([])
  })

  it("is not given once the tree is kept", () => {
    expect(
      logRefusals(new Implement(), foldSession(openedKept).state, good),
    ).toEqual([])
  })
})
