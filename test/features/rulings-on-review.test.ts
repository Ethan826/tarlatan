// The rulings a since-last review's brief lists among those on its
// findings (dogfood-55 ruling 8, fact 11; `rulingsOn`, which
// review-since.ts gives the brief): a ruling an overrule elsewhere of that
// review's finding cites is listed, as one an overrule during its
// correction cites; a ruling on another review's finding with the same id
// is not, and stays in the general list only. Only the open span is read:
// a session id opened twice, with the same review and ruling ids in both
// spans, lists none of the first span's overrules (coordinator ruling R6).
// Counterexamples: a ruling shown only in the general list; rulings
// matched by the short id; an earlier span's overrule read as this one's.
// The brief itself is checked through Program in
// test/program/review-brief-elsewhere.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { FindingOverruledElsewhere } from "../../src/domain/events.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import { rulingsOn } from "../../src/features/rulings.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import {
  approved,
  closed,
  finished,
  intended,
  opId,
  sessionId,
} from "./session-fixtures.ts"
import { corrected } from "./command-fixtures.ts"
import { stateOf } from "./next-fixtures.ts"
import { overruled, recorded, ruled, rulingId } from "./rulings-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"

/** An overrule elsewhere of `findingId` of review n with ruling R`m`. */
const elsewhere = (n: number, findingId: string, m: number) => [
  ruled(m),
  new FindingOverruledElsewhere({
    sessionId,
    reviewOpId: opId(n),
    findingId,
    rulingId: rulingId(m),
    note: "Answered elsewhere.",
  }),
]

/**
 * Review op-2 with F1 and F2, overruled F2 during its correction (R1),
 * a correction, review op-4 with F1, then F1 of op-2 overruled elsewhere
 * (R2) and F1 of op-4 overruled elsewhere (R3).
 */
const log = [
  ...corrected.slice(0, -4),
  recorded(2, ["F1", "F2"]),
  ...overruled(2, "F2", 1),
  ...corrected.slice(-4),
  approved(3, Roles.Reviewer),
  intended(4, Roles.Reviewer),
  finished(4, new ChangesRequested()),
  recorded(4, ["F1"]),
  ...elsewhere(2, "F1", 2),
  ...elsewhere(4, "F1", 3),
]

/**
 * Session s-1 opened twice (dogfood-55 ruling 11; review my6kbe5p-e48kp6
 * F4, coordinator ruling R6). In its first span review op-2 records F1,
 * which a correction leaves out and an overrule elsewhere answers with R1,
 * and the session is closed. In its second span, op-2 again records F1,
 * and the owner adds R1, a plain ruling, then R2, an overrule elsewhere of
 * op-2's F2. The first span's overrule cites R1 too, but its R1 is not
 * this span's.
 */
const reopened = [
  ...corrected.slice(0, -4),
  recorded(2, ["F1"]),
  ...corrected.slice(-4),
  ...elsewhere(2, "F1", 1),
  closed(CloseKinds.Abandoned),
  ...corrected.slice(0, -4),
  recorded(2, ["F1", "F2"]),
  ...corrected.slice(-4),
  ruled(1),
  ...elsewhere(2, "F2", 2),
]

/** The open session of `events`. */
const session = (events: ReadonlyArray<ProjectEvent> = log): OpenSession =>
  Option.getOrElse(openSessionOf(stateOf(events)), () =>
    expect.unreachable("the log has an open session"),
  )

describe("the rulings on a review's findings", () => {
  it("lists those of overrules elsewhere of that review, by review", () => {
    const ids = (reviewOp: number) =>
      rulingsOn(session(), log, opId(reviewOp)).map((ruling) => ruling.id)
    expect(ids(2)).toEqual([rulingId(1), rulingId(2)])
    expect(ids(4)).toEqual([rulingId(3)])
    expect(session().rulings.map((ruling) => ruling.id)).toEqual([
      rulingId(1),
      rulingId(2),
      rulingId(3),
    ])
  })

  it("reads the overrules elsewhere of the open span alone", () => {
    const open = session(reopened)
    expect(open.rulings.map((ruling) => ruling.id)).toEqual([
      rulingId(1),
      rulingId(2),
    ])
    expect(
      rulingsOn(open, reopened, opId(2)).map((ruling) => ruling.id),
    ).toEqual([rulingId(2)])
  })
})
