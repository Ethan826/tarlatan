// `ReviewChecked` with the changes logged since the review (dogfood-25 owner
// ruling 2): with no `changes` it encodes as it always has and needs format
// 1 (a guard); with them it round-trips through its own golden fixture
// (review-checked-changes.json; the one-row-per-member fixture stays as it
// is) and needs format 5, so a log at 4 with no other format-5 event rises
// to 5 on its append alone. A header left at 4 fails here.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { ReviewChecked } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  batchFormat,
  formatNeeded,
  raisedLogVersion,
} from "../../src/domain/log-format.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { reviewCheckedOf } from "../../src/features/session-changes.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"
import {
  hash,
  opId,
  sessionId,
  treeA,
  treeB,
} from "../features/session-fixtures.ts"

/**
 * The fixture's text, read as raw bytes so the comparison is exact; the
 * pattern matches review-checked-changes.json alone.
 */
const fixtureText =
  Object.values(
    rawTexts(
      import.meta.glob<RawModule>("../fixtures/events/review-*.json", {
        query: "?raw",
        eager: true,
      }),
    ),
  )[0] ?? ""

const encode = Schema.encodeUnknownResult(Schema.Array(ProjectEvent))
const decode = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Array(ProjectEvent)),
)

/** The two changes the fixture names. */
const changes = [OpId.make("op-c1"), OpId.make("op-c2")]

/** The fixture's event: review op-2 on treeA, the snapshot on treeB. */
const withChanges = new ReviewChecked({
  sessionId,
  reviewOpId: opId(2),
  reviewedTree: treeA,
  currentTree: treeB,
  changes: Option.some(changes),
})

/** The same review checked on its own tree, with no changes. */
const unchanged = new ReviewChecked({
  sessionId,
  reviewOpId: opId(2),
  reviewedTree: treeA,
  currentTree: treeA,
})

describe("ReviewChecked with changes (dogfood-25 owner ruling 2)", () => {
  it("guard: encodes with no changes key, as before, at format 1", () => {
    expect(encode([unchanged])).toEqual(
      Result.succeed([
        {
          _tag: "ReviewChecked",
          sessionId: "s-1",
          reviewOpId: "op-2",
          reviewedTree: treeA,
          currentTree: treeA,
        },
      ]),
    )
    expect(formatNeeded(unchanged)).toBe(1)
  })

  it("encodes byte for byte as its golden fixture and decodes back", () => {
    const encoded = Result.getOrElse(encode([withChanges]), () => [])
    expect(`${JSON.stringify(encoded, null, 2)}\n`).toBe(fixtureText)
    expect(decode(fixtureText)).toEqual(Result.succeed([withChanges]))
  })

  it("needs format 5 and raises a log at 4 on its append alone", () => {
    expect(formatNeeded(withChanges)).toBe(5)
    expect(batchFormat([withChanges])).toBe(5)
    expect(raisedLogVersion(4, batchFormat([withChanges]))).toEqual(
      Option.some(5),
    )
    expect(raisedLogVersion(4, batchFormat([unchanged]))).toEqual(Option.none())
  })

  it("is written with every change since the review only off its tree", () => {
    const shown = (id: OpId) => ({
      opId: id,
      by: ChangeAuthors.Owner,
      note: "a hand edit",
      paths: [],
      patchDigest: hash,
    })
    const input = {
      sessionId,
      reviewOpId: opId(2),
      reviewedTree: treeA,
      postReviewChanges: changes.map(shown),
    }
    expect(reviewCheckedOf({ ...input, tree: treeA })).toEqual(unchanged)
    expect(reviewCheckedOf({ ...input, tree: treeB })).toEqual(withChanges)
  })
})
