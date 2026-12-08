// `nextCandidates`: every command in order, one `step-ended` per incomplete
// attempt, the overrule of the awaited review, only well-formed ids, and the
// back-up targets or the held back-up alone.
import { describe, it, expect } from "@effect/vitest"
import {
  CloseKinds,
  SessionClose,
  Implement,
  Review,
  Correct,
  Reject,
  StepEnded,
} from "../../src/domain/session.ts"
import {
  Overrule,
  AddRuling,
  GrantRounds,
  Retry,
  BackUp,
  TaskReview,
  AddTaskRuling,
  RunCheck,
} from "../../src/domain/session-commands.ts"
import { Option, Schema } from "effect"
import {
  placeholderFindingId,
  NoIncompleteAttempt,
} from "../../src/domain/next.ts"
import { nextCandidates, awaitedReviewOf } from "../../src/features/next.ts"
import {
  toOpen,
  toAttempt,
  backUpRequested,
  backUpIncomplete,
} from "./line-requests.ts"
import { implementing, changesAsked, implemented } from "./command-fixtures.ts"
import { opId, grantId } from "./session-fixtures.ts"
import { recorded, overruled } from "./rulings-fixtures.ts"
import { lineOf } from "../../src/features/session-line.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { stateOf } from "./next-fixtures.ts"

describe("nextCandidates", () => {
  const close = (how: (typeof CloseKinds)[keyof typeof CloseKinds]) =>
    new SessionClose({ how })
  const fixed = [
    new Implement(),
    new RunCheck({ again: false }),
    new Review(),
    new Correct(),
    new Reject(),
  ]
  const closes = [
    close(CloseKinds.Finished),
    close(CloseKinds.Abandoned),
    close(CloseKinds.Interrupted),
    close(CloseKinds.Unconverged),
  ]
  const owner = (overrule: Overrule) => [
    new AddRuling({ supersedes: Option.none() }),
    overrule,
    new GrantRounds({ count: 1 }),
    new Retry(),
  ]
  const placeholder = new Overrule({
    findingId: placeholderFindingId,
    reviewOpId: Option.none(),
  })
  const plain = (target: BackUp["target"]) =>
    new BackUp({ target, keepCount: false })

  it(
    "lists every command in order, with the open alone as a back-up " +
      "target with no session",
    () => {
      expect(nextCandidates(stateOf([]), Option.none())).toEqual([
        new TaskReview(),
        new AddTaskRuling(),
        ...fixed,
        new NoIncompleteAttempt(),
        ...closes,
        ...owner(placeholder),
        plain(toOpen),
      ])
    },
  )

  it("lists one step-ended per incomplete attempt, with its grant", () => {
    expect(nextCandidates(stateOf(implementing), Option.none())).toEqual([
      new TaskReview(),
      new AddTaskRuling(),
      ...fixed,
      new StepEnded({ opId: opId(1), grantId: grantId(1) }),
      ...closes,
      ...owner(placeholder),
      plain(toOpen),
    ])
  })

  it(
    "overrules the awaited review's first finding not overruled, else " +
      "its first, qualified by its op",
    () => {
      const two = [...changesAsked, recorded(2, ["F1", "F2"])]
      const awaited = awaitedReviewOf(stateOf(two), lineOf(two))
      const overruleOf = (log: ReadonlyArray<ProjectEvent>) =>
        nextCandidates(stateOf(log), awaited).filter(Schema.is(Overrule))
      const qualified = (findingId: string) =>
        new Overrule({ findingId, reviewOpId: Option.some(opId(2)) })
      expect(overruleOf(two)).toEqual([qualified("F1")])
      expect(overruleOf([...two, ...overruled(2, "F1", 1)])).toEqual([
        qualified("F2"),
      ])
      expect(
        overruleOf([
          ...two,
          ...overruled(2, "F1", 1),
          ...overruled(2, "F2", 2),
        ]),
      ).toEqual([qualified("F1")])
    },
  )

  it(
    "offers only an id made of A-Z a-z 0-9 . _ -, else the bare " +
      "placeholder (the owner's ruling R8)",
    () => {
      const outsideAlphabet = [
        'F"2"',
        "F\u{d800}",
        "F\u{fffd}",
        "R2:F1",
        "F 1",
        "F$1",
      ]
      const overruleOf = (findingIds: ReadonlyArray<string>) => {
        const log = [...changesAsked, recorded(2, findingIds)]
        return nextCandidates(
          stateOf(log),
          awaitedReviewOf(stateOf(log), lineOf(log)),
        ).filter(Schema.is(Overrule))
      }
      expect(overruleOf([...outsideAlphabet, "F-3.a_b"])).toEqual([
        new Overrule({
          findingId: "F-3.a_b",
          reviewOpId: Option.some(opId(2)),
        }),
      ])
      expect(overruleOf(outsideAlphabet)).toEqual([placeholder])
    },
  )

  it(
    "lists each back-up target with keepCount false, or the held back-up " +
      "alone",
    () => {
      const backUps = (log: ReadonlyArray<ProjectEvent>) =>
        nextCandidates(stateOf(log), Option.none()).filter(Schema.is(BackUp))
      expect(backUps(implemented)).toEqual([plain(toOpen), plain(toAttempt(1))])
      const held = [
        ...implemented,
        backUpRequested(toOpen, true),
        backUpIncomplete(toOpen),
      ]
      expect(backUps(held)).toEqual([
        new BackUp({ target: toOpen, keepCount: true }),
      ])
    },
  )
})
