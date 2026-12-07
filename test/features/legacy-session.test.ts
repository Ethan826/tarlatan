// C8 (dogfood-24 owner rulings 5 and 12): a log written by slice 1, in the
// encoded shapes test/fixtures/events/encoded-events.json holds, with
// `ReviewScoped`, a `ClientChosen` and no `PolicyRecorded`, decodes and
// folds under this build to the legacy plain map with Claude editing and no
// sources. Its replayed `ClientChosen.scheduled` and recorded scopes stay as
// written; after its correction the flagless review is Codex whole; after
// the passing Claude departure the gate is owed on Codex whole, and a
// passing Codex whole review is the gate. Counterexamples: a missing policy
// read as the default; historical choices recomputed.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Predicate, Result, Schema } from "effect"
import { legacySessionPolicy } from "../../src/domain/client-policy.ts"
import { Clients } from "../../src/domain/clients.ts"
import { NoReviewOwed } from "../../src/domain/next-review.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations } from "../../src/domain/session.ts"
import {
  type SessionAttempt,
  SessionState,
} from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { due } from "./policy-fixtures.ts"

const sessionId = "s-1"
const base = "a".repeat(40)
const tree = "b".repeat(40)
const digest = "c".repeat(64)

/** An attempt's encoded `Intended`, `Launched` and `Finished`. */
const attemptRows = (n: number, role: string, client: string, tag: string) => [
  {
    _tag: "Intended",
    opId: `op-${String(n)}`,
    tranche: "t-1",
    step: { role, round: 0 },
    baseRevision: base,
    grantId: `g-${String(n)}`,
    client,
  },
  { _tag: "Launched", opId: `op-${String(n)}`, pgid: 4242 },
  {
    _tag: "Finished",
    opId: `op-${String(n)}`,
    outcome: { _tag: tag },
    endedAt: 9000,
  },
]

/** The encoded handoff from attempt m to `role`, on the one tree. */
const handoffRow = (m: number, role: string) => ({
  _tag: "HandoffApproved",
  sessionId,
  fromOpId: `op-${String(m)}`,
  toRole: role,
  tree,
  ...(role === Roles.Corrector ? { findingsSha256: digest } : {}),
  attests: Attestations.QuiescenceAndInspection,
})

/** A review's encoded scope, since the one tree for since-last. */
const scopedRow = (n: number, scope: string) => ({
  _tag: "ReviewScoped",
  sessionId,
  opId: `op-${String(n)}`,
  scope,
  ...(scope === ReviewScopes.SinceLast ? { sinceTree: tree } : {}),
})

/** A review's rows: its intent, its scope right after, its launch and end. */
const reviewRows = (n: number, client: string, tag: string, scope: string) => {
  const [intent, ...ending] = attemptRows(n, Roles.Reviewer, client, tag)
  return [intent, scopedRow(n, scope), ...ending]
}

/** The departure slice 1 recorded for review 4: Claude since-last. */
const chosenRow = {
  _tag: "ClientChosen",
  sessionId,
  opId: "op-4",
  scheduled: { client: Clients.Codex, scope: ReviewScopes.Whole },
  chosen: { client: Clients.Claude, scope: ReviewScopes.SinceLast },
  reason: "Codex is near its window's end",
}

const openRows = [
  {
    _tag: "SessionOpened",
    sessionId,
    tranche: "t-1",
    taskPath: "/state/s-1/task.md",
    taskSha256: digest,
    baseRevision: base,
    worktree: { path: "/w", gitDir: "/g", commonDir: "/c" },
  },
  ...attemptRows(1, Roles.Implementer, Clients.Claude, "Success"),
]

const askedRows = [
  handoffRow(1, Roles.Reviewer),
  ...reviewRows(2, Clients.Codex, "ChangesRequested", ReviewScopes.Whole),
  {
    _tag: "FindingsRecorded",
    sessionId,
    reviewOpId: "op-2",
    findings: [{ id: "F1", severity: "major", summary: "Fix it." }],
  },
]

const correctedRows = [
  handoffRow(2, Roles.Corrector),
  ...attemptRows(3, Roles.Corrector, Clients.Claude, "Success"),
]

const departedRows = [
  chosenRow,
  handoffRow(3, Roles.Reviewer),
  ...reviewRows(4, Clients.Claude, "Success", ReviewScopes.SinceLast),
]

const gateRows = [
  handoffRow(4, Roles.Reviewer),
  ...reviewRows(5, Clients.Codex, "Success", ReviewScopes.Whole),
]

/** The rows decoded as this build decodes a log; fails the test if not. */
const decoded = (rows: ReadonlyArray<unknown>) => {
  const result = Schema.decodeUnknownResult(Schema.Array(ProjectEvent))(rows)
  expect(Result.isSuccess(result)).toBe(true)
  return Result.getOrElse(result, () => [])
}

/** The scope an attempt recorded, none when it recorded none. */
const scopeOf = (attempt: SessionAttempt) =>
  Option.map(attempt.scope, (scoped) => scoped.scope)

/** The open session the rows fold to. */
const sessionOf = (rows: ReadonlyArray<unknown>) =>
  openSessionOf(foldSession(decoded(rows)).state)

describe("a slice-1 log under this build (C8)", () => {
  it("keeps the legacy map, Claude editing, and no sources", () => {
    const session = sessionOf([...openRows, ...askedRows])
    expect(Option.map(session, (open) => open.policy)).toEqual(
      Option.some(legacySessionPolicy),
    )
    expect(Option.flatMap(session, (open) => open.policySources)).toEqual(
      Option.none(),
    )
  })

  it("prints no policySources key in the encoded state (ruling 17)", () => {
    const state = foldSession(decoded([...openRows, ...askedRows])).state
    const encoded: unknown = Result.getOrElse(
      Schema.encodeUnknownResult(Schema.toCodecJson(SessionState))(state),
      () => null,
    )
    const session: unknown = Predicate.isObject(encoded)
      ? Reflect.get(encoded, "session")
      : null
    expect(Predicate.isObject(session)).toBe(true)
    expect(Predicate.isObject(session) && "policySources" in session).toBe(
      false,
    )
    expect(Predicate.isObject(session) && "policy" in session).toBe(true)
  })

  it("schedules Codex whole after its correction, not Claude", () => {
    const session = sessionOf([...openRows, ...askedRows, ...correctedRows])
    expect(Option.map(session, (open) => open.nextReview)).toEqual(
      due(Clients.Codex, ReviewScopes.Whole),
    )
  })

  it("keeps the recorded departure and scopes as written", () => {
    const rows = [...openRows, ...askedRows, ...correctedRows, ...departedRows]
    const session = sessionOf(rows)
    const attempts = Option.getOrElse(
      Option.map(session, (open) => open.attempts),
      () => [],
    )
    const departure = Arr.findFirst(attempts, (a) => Option.isSome(a.chosen))
    expect(
      Option.map(
        Option.flatMap(departure, (a) => a.chosen),
        (chosen) => chosen.scheduled,
      ),
    ).toEqual(
      Option.some({
        client: Clients.Codex,
        scope: Option.some(ReviewScopes.Whole),
      }),
    )
    expect(Arr.map(attempts, scopeOf)).toEqual([
      Option.none(),
      Option.some(ReviewScopes.Whole),
      Option.none(),
      Option.some(ReviewScopes.SinceLast),
    ])
    expect(Option.map(session, (open) => open.nextReview)).toEqual(
      due(Clients.Codex, ReviewScopes.Whole, true),
    )
  })

  it("takes a passing Codex whole review as its gate", () => {
    const rows = [
      ...openRows,
      ...askedRows,
      ...correctedRows,
      ...departedRows,
      ...gateRows,
    ]
    const session = sessionOf(rows)
    expect(Option.flatMap(session, (open) => open.standingGate)).toEqual(
      Option.some("op-5"),
    )
    expect(Option.map(session, (open) => open.nextReview)).toEqual(
      Option.some(new NoReviewOwed()),
    )
  })
})
