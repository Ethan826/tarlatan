// What `next` decides (dogfood-14 owner rulings 2 to 4), as pure
// functions over folded logs. The rounds count grants and refunds, so a
// limit that ignored grants, or a count of every correction launched,
// fails here. A verdict is the rules' own: a quota hold of the launched
// client shows as allowed with `--waive`, and a refusal lists its reasons'
// tags in the rules' order. The commands and their arguments follow the
// ruling: one `step-ended` per incomplete attempt, the overrule of the
// awaited review's first finding not overruled, and the held back-up alone
// while one holds the session.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import type { ProjectEvent } from "../../src/domain/events.ts"
import {
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
  NoIncompleteAttempt,
  placeholderFindingId,
} from "../../src/domain/next.ts"
import {
  ChangesRequested,
  Crashed,
  Success,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  AddRuling,
  AddTaskRuling,
  BackUp,
  CloseKinds,
  Correct,
  GrantRounds,
  Implement,
  Overrule,
  Reject,
  Retry,
  Review,
  SessionClose,
  StepEnded,
  TaskReview,
} from "../../src/domain/session.ts"
import {
  CorrectionsExhausted,
  NotAttested,
  WrongState,
} from "../../src/features/command-rules.ts"
import {
  awaitedReview,
  awaitedReviewOf,
  lastAttemptOnLine,
  nextCandidates,
  nextRounds,
  nextVerdict,
  refusalTag,
  stateName,
} from "../../src/features/next.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  changesAsked,
  codex,
  corrected,
  good,
  implementCrashed,
  implemented,
  implementing,
  quota,
  reviewClean,
  twiceCorrected,
} from "./command-fixtures.ts"
import {
  backUp,
  backUpIncomplete,
  backUpRequested,
  toAttempt,
  toOpen,
} from "./line-fixtures.ts"
import { granted, overruled, recorded } from "./rulings-fixtures.ts"
import { grantId, opId } from "./session-fixtures.ts"

const stateOf = (log: ReadonlyArray<ProjectEvent>) => foldSession(log).state

const sessionOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrUndefined(openSessionOf(stateOf(log)))

/** The rounds of the session `log` leaves open. */
const roundsOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(openSessionOf(stateOf(log)), nextRounds)

describe("nextRounds", () => {
  it("counts the corrections against the limit with no grant", () => {
    expect(roundsOf(implemented)).toEqual(
      Option.some({ used: 0, limit: 2, remaining: 2 }),
    )
    expect(roundsOf(corrected)).toEqual(
      Option.some({ used: 1, limit: 2, remaining: 1 }),
    )
    expect(roundsOf(twiceCorrected)).toEqual(
      Option.some({ used: 2, limit: 2, remaining: 0 }),
    )
  })

  it("raises the limit by every grant of the session", () => {
    expect(roundsOf([...twiceCorrected, granted(1)])).toEqual(
      Option.some({ used: 2, limit: 3, remaining: 1 }),
    )
    expect(roundsOf([...twiceCorrected, granted(1), granted(2)])).toEqual(
      Option.some({ used: 2, limit: 5, remaining: 3 }),
    )
  })

  it("refunds the corrections a back-up supersedes, and keeps them with --keep-count", () => {
    expect(roundsOf([...twiceCorrected, ...backUp(toAttempt(2))])).toEqual(
      Option.some({ used: 0, limit: 2, remaining: 2 }),
    )
    expect(
      roundsOf([...twiceCorrected, ...backUp(toAttempt(2), true)]),
    ).toEqual(Option.some({ used: 2, limit: 2, remaining: 0 }))
  })
})

describe("nextVerdict", () => {
  it("is allowed when the rules allow, and allowed with --waive under the client's quota hold", () => {
    expect(nextVerdict(new Review(), stateOf(implemented), codex)).toEqual(
      new NextAllowed(),
    )
    expect(
      nextVerdict(new Review(), stateOf(implemented), {
        ...codex,
        holds: [quota(Clients.Codex)],
      }),
    ).toEqual(new NextAllowedWithWaive())
    expect(
      nextVerdict(new Implement(), stateOf([...implemented].slice(0, 1)), {
        ...good,
        holds: [quota(Clients.Codex)],
      }),
    ).toEqual(new NextAllowed())
  })

  it("lists the tags of every reason, in the rules' order", () => {
    expect(
      nextVerdict(new Correct(), stateOf(implemented), {
        ...good,
        attested: false,
      }),
    ).toEqual(
      new NextRefused({
        refusals: ["WrongState", "NotAttested", "TreeChanged"],
      }),
    )
    expect(nextVerdict(new Correct(), stateOf(twiceCorrected), good)).toEqual(
      new NextRefused({ refusals: ["CorrectionsExhausted"] }),
    )
  })

  it("names a refusal and a state by their tags", () => {
    expect(refusalTag(new NotAttested())).toBe("NotAttested")
    expect(
      refusalTag(new CorrectionsExhausted({ corrections: 2, limit: 2 })),
    ).toBe("CorrectionsExhausted")
    expect(refusalTag(new WrongState({ state: stateOf([]) }))).toBe(
      "WrongState",
    )
    expect(
      [stateOf([]), stateOf(implemented), stateOf(implementing)].map(stateName),
    ).toEqual(["NoSession", "AwaitingHandoff", "AttemptIncomplete"])
  })
})

describe("nextCandidates", () => {
  const close = (how: (typeof CloseKinds)[keyof typeof CloseKinds]) =>
    new SessionClose({ how })
  const fixed = [new Implement(), new Review(), new Correct(), new Reject()]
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

  it("lists every command in order, with the open alone as a back-up target with no session", () => {
    expect(nextCandidates(stateOf([]), Option.none())).toEqual([
      new TaskReview(),
      new AddTaskRuling(),
      ...fixed,
      new NoIncompleteAttempt(),
      ...closes,
      ...owner(placeholder),
      plain(toOpen),
    ])
  })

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

  it("overrules the awaited review's first finding not overruled, else its first, qualified by its op", () => {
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
      overruleOf([...two, ...overruled(2, "F1", 1), ...overruled(2, "F2", 2)]),
    ).toEqual([qualified("F1")])
  })

  it("offers only an id made of A-Z a-z 0-9 . _ -, else the bare placeholder (the owner's ruling R8)", () => {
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
      new Overrule({ findingId: "F-3.a_b", reviewOpId: Option.some(opId(2)) }),
    ])
    expect(overruleOf(outsideAlphabet)).toEqual([placeholder])
  })

  it("lists each back-up target with keepCount false, or the held back-up alone", () => {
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
  })
})

describe("the awaited review and the last attempt", () => {
  it("is the review whose correction the state awaits, else the last review on the line", () => {
    expect(awaitedReviewOf(stateOf(implemented), lineOf(implemented))).toEqual(
      Option.none(),
    )
    expect(
      awaitedReviewOf(stateOf(changesAsked), lineOf(changesAsked)),
    ).toEqual(Option.some(opId(2)))
    expect(awaitedReviewOf(stateOf(reviewClean), lineOf(reviewClean))).toEqual(
      Option.some(opId(2)),
    )
    expect(awaitedReviewOf(stateOf(corrected), lineOf(corrected))).toEqual(
      Option.some(opId(2)),
    )
    expect(
      awaitedReviewOf(stateOf(twiceCorrected), lineOf(twiceCorrected)),
    ).toEqual(Option.some(opId(6)))
    const backedUp = [...twiceCorrected, ...backUp(toAttempt(2))]
    expect(awaitedReviewOf(stateOf(backedUp), lineOf(backedUp))).toEqual(
      Option.some(opId(2)),
    )
  })

  it("shows each finding with its qualified id, severity and whether it is overruled", () => {
    const log = [
      ...changesAsked,
      recorded(2, ["F1", "R2:F1"]),
      ...overruled(2, "F1", 1),
    ]
    expect(
      Option.map(Option.fromNullishOr(sessionOf(log)), (session) =>
        awaitedReview(session, opId(2)),
      ),
    ).toEqual(
      Option.some({
        opId: opId(2),
        findings: [
          { qualifiedId: "op-2:F1", severity: "major", overruled: true },
          { qualifiedId: "op-2:R2:F1", severity: "major", overruled: false },
        ],
      }),
    )
  })

  it("is the attempt at the line's position, with its outcome and whether it is usable", () => {
    const lastOf = (log: ReadonlyArray<ProjectEvent>) =>
      Option.flatMap(lineOf(log), lastAttemptOnLine)
    expect(lastOf(implementing)).toEqual(Option.none())
    expect(lastOf(implemented)).toEqual(
      Option.some({
        role: Roles.Implementer,
        opId: opId(1),
        outcome: new Success(),
        usable: true,
      }),
    )
    expect(lastOf(implementCrashed)).toEqual(
      Option.some({
        role: Roles.Implementer,
        opId: opId(1),
        outcome: new Crashed({ signal: "SIGKILL" }),
        usable: false,
      }),
    )
    expect(lastOf([...twiceCorrected, ...backUp(toAttempt(2))])).toEqual(
      Option.some({
        role: Roles.Reviewer,
        opId: opId(2),
        outcome: new ChangesRequested(),
        usable: true,
      }),
    )
  })
})
