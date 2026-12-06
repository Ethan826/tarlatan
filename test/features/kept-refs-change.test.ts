// The change point's ref (dogfood-22 owner ruling 3): `pointOfRef` reads
// `<sessionId>/<opId>/change` as `KeptAtChange`; two changes are distinct
// points, compared by their operation, never by kind alone; and in status a
// change ref a `SnapshotKept` names is kept, an unrecorded one an orphan.
import { describe, it, expect } from "@effect/vitest"
import { Option } from "effect"
import { KeptAtChange, KeptAtEnd } from "../../src/domain/kept-points.ts"
import { OpId } from "../../src/domain/ids.ts"
import { pointOfRef } from "../../src/features/kept-ref-points.ts"
import { keptRefsBySession } from "../../src/features/kept-refs.ts"
import { isKeptAt } from "../../src/features/kept-trees.ts"
import { sessionId } from "./session-fixtures.ts"
import { kept, listed, tree } from "./kept-refs-fixtures.ts"

const changeAt = (op: string) => new KeptAtChange({ opId: OpId.make(op) })

describe("the change point", () => {
  it("is read from a change ref by the writer's segment", () => {
    expect(pointOfRef("refs/tarlatan/s-1/op-c1/change")).toEqual(
      Option.some(changeAt("op-c1")),
    )
    expect(pointOfRef("refs/tarlatan/s-1/change")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/op-c1/change/more")).toEqual(
      Option.none(),
    )
  })

  it("is the same point only for the same operation", () => {
    const first = kept(sessionId, changeAt("op-c1"), "refs/tarlatan/s-1/a")
    expect(isKeptAt(sessionId, changeAt("op-c1"))(first)).toBe(true)
    expect(isKeptAt(sessionId, changeAt("op-c2"))(first)).toBe(false)
    const end = new KeptAtEnd({ opId: OpId.make("op-c1") })
    expect(isKeptAt(sessionId, end)(first)).toBe(false)
  })

  it("marks a recorded change ref kept and an unrecorded one an orphan", () => {
    const recorded = "refs/tarlatan/s-1/op-c1/change"
    const unrecorded = "refs/tarlatan/s-1/op-c2/change"
    const log = [kept(sessionId, changeAt("op-c1"), recorded)]
    expect(
      keptRefsBySession([listed(recorded), listed(unrecorded)], log),
    ).toEqual([
      {
        sessionId: "s-1",
        refs: [
          {
            ref: recorded,
            tree: Option.some(tree),
            point: Option.some(changeAt("op-c1")),
            orphan: false,
          },
          {
            ref: unrecorded,
            tree: Option.some(tree),
            point: Option.some(changeAt("op-c2")),
            orphan: true,
          },
        ],
      },
    ])
  })
})
