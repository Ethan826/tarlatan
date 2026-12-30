// Which recorded finding a logged change's note names (owner ruling R8,
// gate mxnuzell-xkvex0 F2; new behavior, replacing review mxncve6r-hqjbjs
// F2's punctuation fallback). A note's tokens are split on white space
// only, and a token names a recorded qualified id only when it equals it.
// With `op-2:F2.` and `op-2:F2` both recorded, the note "op-2:F2." names
// exactly the first and "op-2:F2" exactly the second; "op-2:F2," and
// "op-2:F2.!" name nothing; an id at the start and at the end of a note is
// named; a recorded id holding a comma is named whole. The same holds for
// a finding's `namedBy`. Counterexamples: punctuation stripped, so
// "op-2:F2.!" is attributed to `op-2:F2`; a comma split, so
// `op-2:F2,detail` is never named.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  namedIds,
  shownFinding,
} from "../../src/features/account-finding-shown.ts"
import { finding } from "../program/account-copy-fixtures.ts"
import { accountSession, base, op } from "./account-fixtures.ts"

/** The two ids recorded in one review, the first ending in a period. */
const known = ["op-2:F2.", "op-2:F2"]

/** Change 4, logged by the owner with `note`. */
const changeNoting = (note: string) =>
  new ChangeRecorded({
    sessionId: accountSession,
    opId: op(4),
    by: ChangeAuthors.Owner,
    note,
    from: base,
    to: base,
    paths: [],
    patchFile: "/state/change.patch",
    patchDigest: Sha256.make("c".repeat(64)),
  })

/** The changes that name finding `id` of review op-2, by `namedBy`. */
const namedByOf = (id: string, note: string) =>
  shownFinding(
    {
      overrules: [],
      rulings: [],
      changes: [changeNoting(note)],
      settlements: [],
    },
    op(2),
    finding(id, "major", "a.txt"),
    Option.none(),
    Option.none(),
  ).namedBy

/** Each note and the ids it names, both ids recorded. */
const noteCases = [
  ["Addressed op-2:F2.", ["op-2:F2."]],
  ["Addressed op-2:F2", ["op-2:F2"]],
  ["Addressed op-2:F2,", []],
  ["Addressed op-2:F2.!", []],
  ["Addressed (op-2:F2)", []],
  ["op-2:F2 at the start", ["op-2:F2"]],
  ["at the end op-2:F2.", ["op-2:F2."]],
  ["op-2:F2\top-2:F2.\n", known],
  ["Addressed op-2:F20", []],
] as const

describe("a note's finding ids", () => {
  it("names an id only by a whole token equal to it", () => {
    for (const [note, named] of noteCases) {
      expect([note, namedIds(note, known)]).toEqual([note, named])
    }
  })

  it("names a recorded id holding a comma whole", () => {
    const withComma = ["op-2:F2,detail", "op-2:F2"]
    expect(namedIds("Fixed op-2:F2,detail", withComma)).toEqual([
      "op-2:F2,detail",
    ])
  })

  it("shows the note beside the exact finding only", () => {
    expect(namedByOf("F2.", "Addressed op-2:F2.")).toEqual([op(4)])
    expect(namedByOf("F2", "Addressed op-2:F2.")).toEqual([])
    expect(namedByOf("F2", "Addressed op-2:F2")).toEqual([op(4)])
    expect(namedByOf("F2", "Addressed op-2:F2!")).toEqual([])
    expect(namedByOf("F2.", "Addressed op-2:F2.!")).toEqual([])
  })
})
