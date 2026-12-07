// The session fold's rulings, findings and overrules, and the pure
// helpers the rules and briefs ask (v0.2.0, dogfood-6b, owner rulings 2
// and 5): rulings in session order with both supersede marks, findings
// and overrules named by review and finding id together, events of
// another session ignored.
import { describe, it, expect } from "@effect/vitest"
import { opened, opId } from "./session-fixtures.ts"
import {
  ruled,
  rulingId,
  recorded,
  finding,
  overruled,
} from "./rulings-fixtures.ts"
import { Option } from "effect"
import { SessionId } from "../../src/domain/session.ts"
import {
  RulingAdded,
  FindingsRecorded,
  FindingOverruled,
} from "../../src/domain/events.ts"
import { changesAsked, reviewClean } from "./command-fixtures.ts"
import {
  nextRulingId,
  rulingOf,
  recordedFindings,
  recordedFinding,
  isOverruled,
  everyFindingOverruled,
  someFindingOverruled,
} from "../../src/features/rulings.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { bothOverruled, reReviewed, twoFindings } from "./rulings-logs.ts"

/**
 * An open session with nothing in it, returned only after `sessionOf` has
 * already failed the test.
 */
const emptySession: OpenSession = {
  opened: opened(),
  attempts: [],
  reports: [],
  corrections: 0,
  reviewedTree: Option.none(),
  currentTree: Option.none(),
  rulings: [],
  findings: [],
  overrules: [],
  roundsGranted: [],
  heldRestore: Option.none(),
  backUpTargets: [],
  ...{ lastReview: Option.none(), standingGate: Option.none() },
}

/** The open session the log folds to; fails the test when none is open. */
const sessionOf = (log: ReadonlyArray<ProjectEvent>): OpenSession => {
  const session = openSessionOf(foldSession(log).state)
  expect(Option.isSome(session)).toBe(true)
  return Option.getOrElse(session, () => emptySession)
}

describe("the fold's rulings", () => {
  it("starts an open session with no ruling, finding or overrule", () => {
    const session = sessionOf([opened()])
    expect([session.rulings, session.findings, session.overrules]).toEqual([
      [],
      [],
      [],
    ])
  })

  it("keeps rulings in order, and marks both ends of a supersession", () => {
    const session = sessionOf([
      opened(),
      ruled(1),
      ruled(2),
      ruled(3, Option.some(1)),
      ruled(4, Option.some(3)),
    ])
    expect(session.rulings).toEqual([
      {
        id: rulingId(1),
        text: "Ruling 1.",
        supersedes: Option.none(),
        supersededBy: Option.some(rulingId(3)),
      },
      {
        id: rulingId(2),
        text: "Ruling 2.",
        supersedes: Option.none(),
        supersededBy: Option.none(),
      },
      {
        id: rulingId(3),
        text: "Ruling 3.",
        supersedes: Option.some(rulingId(1)),
        supersededBy: Option.some(rulingId(4)),
      },
      {
        id: rulingId(4),
        text: "Ruling 4.",
        supersedes: Option.some(rulingId(3)),
        supersededBy: Option.none(),
      },
    ])
  })

  it("keeps the findings and the overrules of each review", () => {
    const session = sessionOf(bothOverruled)
    expect(session.findings).toEqual([recorded(2, ["F1", "F2"])])
    expect(session.overrules).toEqual([
      { reviewOpId: opId(2), findingId: "F1", rulingId: rulingId(1) },
      { reviewOpId: opId(2), findingId: "F2", rulingId: rulingId(2) },
    ])
  })

  it("ignores rulings, findings and overrules naming another session", () => {
    const other = SessionId.make("s-2")
    const elsewhere = [
      new RulingAdded({
        sessionId: other,
        rulingId: rulingId(3),
        text: "Elsewhere.",
        supersedes: Option.some(rulingId(1)),
      }),
      new FindingsRecorded({
        sessionId: other,
        reviewOpId: opId(2),
        findings: [finding("F3")],
      }),
      new FindingOverruled({
        sessionId: other,
        reviewOpId: opId(2),
        findingId: "F3",
        rulingId: rulingId(3),
        note: "Elsewhere.",
      }),
    ]
    const fresh = sessionOf([...changesAsked, ...elsewhere])
    expect([fresh.rulings, fresh.findings, fresh.overrules]).toEqual([
      [],
      [],
      [],
    ])
    const kept = sessionOf([...bothOverruled, ...elsewhere])
    expect(kept.rulings).toEqual([
      {
        id: rulingId(1),
        text: "Ruling 1.",
        supersedes: Option.none(),
        supersededBy: Option.none(),
      },
      {
        id: rulingId(2),
        text: "Ruling 2.",
        supersedes: Option.none(),
        supersededBy: Option.none(),
      },
    ])
    expect(kept.findings).toEqual([recorded(2, ["F1", "F2"])])
    expect(kept.overrules).toEqual([
      { reviewOpId: opId(2), findingId: "F1", rulingId: rulingId(1) },
      { reviewOpId: opId(2), findingId: "F2", rulingId: rulingId(2) },
    ])
  })

  it("forgets the rulings of a closed session when the next one opens", () => {
    const session = sessionOf([
      opened(),
      ruled(1),
      opened(SessionId.make("s-2")),
    ])
    expect(session.rulings).toEqual([])
  })
})

describe("nextRulingId", () => {
  it("is R1 first, and counts every ruling, an overrule's included", () => {
    expect(nextRulingId(sessionOf([opened()]))).toBe(rulingId(1))
    expect(
      nextRulingId(
        sessionOf([...twoFindings, ruled(1), ...overruled(2, "F1", 2)]),
      ),
    ).toBe(rulingId(3))
  })
})

describe("rulingOf", () => {
  it("finds a recorded ruling and nothing else", () => {
    const session = sessionOf([opened(), ruled(1)])
    expect(
      Option.map(rulingOf(session, rulingId(1)), (ruling) => ruling.text),
    ).toEqual(Option.some("Ruling 1."))
    expect(rulingOf(session, rulingId(2))).toEqual(Option.none())
  })
})

describe("recordedFindings and recordedFinding", () => {
  it(
    "read a review's findings by its opId, and none for a review that " +
      "recorded none",
    () => {
      const session = sessionOf(twoFindings)
      expect(recordedFindings(session, opId(2))).toEqual(
        Option.some([finding("F1"), finding("F2")]),
      )
      expect(recordedFindings(session, opId(1))).toEqual(Option.none())
      expect(recordedFinding(session, opId(2), "F2")).toEqual(
        Option.some(finding("F2")),
      )
      expect(recordedFinding(session, opId(2), "F3")).toEqual(Option.none())
      expect(recordedFindings(sessionOf(changesAsked), opId(2))).toEqual(
        Option.none(),
      )
    },
  )
})

describe("isOverruled, everyFindingOverruled and someFindingOverruled", () => {
  it("name a finding by its review and its id together", () => {
    const session = sessionOf(reReviewed)
    expect(isOverruled(session, opId(2), "F1")).toBe(true)
    expect(isOverruled(session, opId(3), "F1")).toBe(false)
    expect(everyFindingOverruled(session, opId(2))).toBe(true)
    expect(everyFindingOverruled(session, opId(3))).toBe(false)
    expect(someFindingOverruled(session, opId(3))).toBe(false)
  })

  it("tell every from some on a two-finding review", () => {
    const one = sessionOf([...twoFindings, ...overruled(2, "F2", 1)])
    expect(someFindingOverruled(one, opId(2))).toBe(true)
    expect(everyFindingOverruled(one, opId(2))).toBe(false)
    expect(someFindingOverruled(sessionOf(twoFindings), opId(2))).toBe(false)
  })

  it("never hold for a review with no findings recorded", () => {
    const session = sessionOf([...reviewClean, recorded(2, [])])
    expect(everyFindingOverruled(session, opId(2))).toBe(false)
    expect(someFindingOverruled(session, opId(2))).toBe(false)
  })

  it("keep a finding overruled after its ruling is superseded", () => {
    const session = sessionOf([...bothOverruled, ruled(3, Option.some(1))])
    expect(isOverruled(session, opId(2), "F1")).toBe(true)
    expect(everyFindingOverruled(session, opId(2))).toBe(true)
  })
})
