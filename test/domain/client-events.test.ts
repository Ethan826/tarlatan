// Client selection's events (dogfood-23 owner ruling 3): each round-trips
// through the project log's union, each needs format 5, a review scope's
// since tree is present exactly for `since-last`, and a reason or a waiver's
// note is a `ChangeNote` (one line, not blank, at most 500 code points).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Result, Schema } from "effect"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { formatNeeded } from "../../src/domain/log-format.ts"
import { changeNoteMaxCodePoints } from "../../src/domain/change-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import {
  clientChosen,
  gateWaived,
  scopedSinceLast,
  scopedWhole,
  sinceTree,
} from "./client-events-fixtures.ts"

const encode = Schema.encodeUnknownResult(ProjectEvent)
const decode = Schema.decodeUnknownResult(ProjectEvent)

/** The event encoded as a log row and decoded again. */
const roundTrip = (event: ProjectEvent) => Result.flatMap(encode(event), decode)

/** Whether a row decodes as a project event. */
const decodes = (row: unknown) => Result.isSuccess(decode(row))

const events = [clientChosen, scopedSinceLast, scopedWhole, gateWaived]

/** `clientChosen` as its log row. */
const chosen = {
  _tag: "ClientChosen",
  sessionId: "s-1",
  opId: "op-8",
  scheduled: { client: Clients.Codex, scope: ReviewScopes.Whole },
  chosen: { client: Clients.Claude, scope: ReviewScopes.SinceLast },
  reason: "Codex is near its window's end",
}

/** `gateWaived` as its log row. */
const waived = { _tag: "GateWaived", sessionId: "s-1", note: "Out of quota" }

describe("client selection's events", () => {
  it("each round-trips through the project log's union", () => {
    Arr.forEach(events, (event) => {
      expect(roundTrip(event)).toEqual(Result.succeed(event))
    })
  })

  it("each needs format 5, never 4", () => {
    expect(Arr.map(events, formatNeeded)).toEqual([5, 5, 5, 5])
  })

  it("decodes the rows of a departure and a waiver", () => {
    expect(decode(chosen)).toEqual(Result.succeed(clientChosen))
    expect(decodes(waived)).toBe(true)
  })

  it("encodes a whole scope with no since tree key", () => {
    expect(Result.getOrUndefined(encode(scopedWhole))).toEqual({
      _tag: "ReviewScoped",
      sessionId: "s-1",
      opId: "op-9",
      scope: ReviewScopes.Whole,
    })
  })

  it(
    "refuses a since-last scope without its since tree and a whole one " +
      "with a tree",
    () => {
      const row = { _tag: "ReviewScoped", sessionId: "s-1", opId: "op-1" }
      const { Whole, SinceLast } = ReviewScopes
      expect(decodes({ ...row, scope: SinceLast })).toBe(false)
      expect(decodes({ ...row, scope: Whole, sinceTree })).toBe(false)
      expect(decodes({ ...row, scope: SinceLast, sinceTree })).toBe(true)
      expect(decodes({ ...row, scope: Whole })).toBe(true)
      expect(decodes({ ...row, scope: "partial" })).toBe(false)
    },
  )

  it(
    "takes a reason and a note of the ChangeNote rules: up to the bound, " +
      "never empty, blank or on two lines",
    () => {
      const atBound = "x".repeat(changeNoteMaxCodePoints)
      const pastBound = "x".repeat(changeNoteMaxCodePoints + 1)
      expect(decodes({ ...chosen, reason: atBound })).toBe(true)
      expect(decodes({ ...chosen, reason: pastBound })).toBe(false)
      Arr.forEach(["", "   ", "two\nlines"], (bad) => {
        expect(decodes({ ...chosen, reason: bad })).toBe(false)
        expect(decodes({ ...waived, note: bad })).toBe(false)
      })
      expect(decodes({ ...waived, note: atBound })).toBe(true)
    },
  )

  it("refuses an unknown client in a choice", () => {
    expect(decodes({ ...chosen, chosen: { client: "gpt" } })).toBe(false)
    expect(decodes({ ...chosen, chosen: { client: Clients.Claude } })).toBe(
      true,
    )
  })
})
