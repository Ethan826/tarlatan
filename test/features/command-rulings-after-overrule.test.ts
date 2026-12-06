// `review` again and `correct` after an overrule: `review` is allowed on the
// reviewed tree and, after an edit, on any tree that passes; it is refused on a
// changed tree or without an overrule; `correct` stays allowed after a partial
// overrule.
import { describe, it, expect } from "@effect/vitest"
import {
  decide,
  codex,
  ok,
  refusals,
  wrongState,
  changesAsked,
  implemented,
  drift,
} from "./command-fixtures.ts"
import { Review, Correct } from "../../src/domain/session.ts"
import { oneOverruled, twoFindings } from "./command-rulings-fixtures.ts"
import { treeB, treeA } from "./session-fixtures.ts"
import { TreeChanged } from "../../src/features/command-rules.ts"
import { Option } from "effect"
import { snapshotOf } from "./command-rulings-snapshot.ts"

describe("review again after an overrule", () => {
  it("is allowed on the reviewed tree after one overrule", () => {
    expect(decide(new Review(), oneOverruled, codex)).toEqual(ok)
  })

  it("is refused on a changed tree", () => {
    expect(
      refusals(new Review(), oneOverruled, snapshotOf(codex, treeB)),
    ).toEqual([
      new TreeChanged({ reviewed: Option.some(treeA), current: treeB }),
      drift(treeB),
    ])
  })

  it("is refused without an overrule, as before", () => {
    expect(refusals(new Review(), twoFindings, codex)).toEqual([
      wrongState(twoFindings),
    ])
    expect(refusals(new Review(), changesAsked, codex)).toEqual([
      wrongState(changesAsked),
    ])
  })

  it(
    "after an edit needs a snapshot that passes on the current tree, " +
      "and refuses another tree only as drift (dogfood-22)",
    () => {
      expect(
        decide(new Review(), implemented, snapshotOf(codex, treeA)),
      ).toEqual(ok)
      expect(
        refusals(new Review(), implemented, snapshotOf(codex, treeB)),
      ).toEqual([drift(treeB)])
    },
  )
})

describe("correct after a partial overrule", () => {
  it("stays allowed", () => {
    expect(decide(new Correct(), oneOverruled)).toEqual(ok)
  })
})
