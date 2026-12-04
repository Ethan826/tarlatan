// What status shows about kept refs (dogfood-8 owner ruling 6), from the
// listed refs and the log alone: the point a ref's name reads as, every
// ref grouped by session id with an orphan marked when no `SnapshotKept`
// names it, and every attempt of the open session with no kept end tree,
// finished, interrupted or attested ended by the owner (review F4).
import { describe, it, expect } from "@effect/vitest"
import { keptRefsBySession } from "../../src/features/kept-refs.ts"
import { pointOfRef } from "../../src/features/kept-ref-points.ts"
import { Option } from "effect"
import {
  KeptAtOpen,
  KeptAtStart,
  KeptAtEnd,
} from "../../src/domain/kept-points.ts"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { OpId } from "../../src/domain/ids.ts"
import { opId, sessionId } from "./session-fixtures.ts"
import { kept, listed, otherSession, tree } from "./kept-refs-fixtures.ts"

/** The tree status shows for a ref that points at a kept commit. */
const shownTree = Option.some(tree)

describe("pointOfRef", () => {
  it("reads open, start and end refs by the writer's segments", () => {
    expect(pointOfRef("refs/tarlatan/s-1/open")).toEqual(
      Option.some(new KeptAtOpen()),
    )
    expect(pointOfRef("refs/tarlatan/s-1/op-2/start")).toEqual(
      Option.some(new KeptAtStart({ opId: OpId.make("op-2") })),
    )
    expect(pointOfRef("refs/tarlatan/s-1/op-2/end")).toEqual(
      Option.some(new KeptAtEnd({ opId: OpId.make("op-2") })),
    )
  })

  it("reads no point from any other shape", () => {
    expect(pointOfRef("refs/tarlatan/s-1")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/start")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/op-2/middle")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/op-2/start/more")).toEqual(
      Option.none(),
    )
    expect(pointOfRef("refs/tarlatan/s-1/.bad/start")).toEqual(Option.none())
  })
})

describe("keptRefsBySession", () => {
  it(
    "groups the refs by session id in git's order and marks a ref no " +
      "SnapshotKept names as an orphan",
    () => {
      const start = new KeptAtStart({ opId: opId(1) })
      const refs = [
        listed("refs/tarlatan/s-1/op-1/end"),
        listed("refs/tarlatan/s-1/op-1/start"),
        listed("refs/tarlatan/s-1/open"),
        listed("refs/tarlatan/s-2/open"),
      ]
      const log = [
        kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open"),
        kept(sessionId, start, "refs/tarlatan/s-1/op-1/start"),
        kept(otherSession, new KeptAtOpen(), "refs/tarlatan/s-2/open"),
      ]
      expect(keptRefsBySession(refs, log)).toEqual([
        {
          sessionId: "s-1",
          refs: [
            {
              ref: "refs/tarlatan/s-1/op-1/end",
              tree: shownTree,
              point: Option.some(new KeptAtEnd({ opId: opId(1) })),
              orphan: true,
            },
            {
              ref: "refs/tarlatan/s-1/op-1/start",
              tree: shownTree,
              point: Option.some(start),
              orphan: false,
            },
            {
              ref: "refs/tarlatan/s-1/open",
              tree: shownTree,
              point: Option.some(new KeptAtOpen()),
              orphan: false,
            },
          ],
        },
        {
          sessionId: "s-2",
          refs: [
            {
              ref: "refs/tarlatan/s-2/open",
              tree: shownTree,
              point: Option.some(new KeptAtOpen()),
              orphan: false,
            },
          ],
        },
      ])
    },
  )

  it(
    "shows a ref that points at no commit " + "with no tree, beside a kept one",
    () => {
      const odd = new ListedRef({
        ref: "refs/tarlatan/s-1/op-1/end",
        object: tree,
        tree: Option.none(),
      })
      const log = [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")]
      expect(
        keptRefsBySession([odd, listed("refs/tarlatan/s-1/open")], log),
      ).toEqual([
        {
          sessionId: "s-1",
          refs: [
            {
              ref: "refs/tarlatan/s-1/op-1/end",
              tree: Option.none(),
              point: Option.some(new KeptAtEnd({ opId: opId(1) })),
              orphan: true,
            },
            {
              ref: "refs/tarlatan/s-1/open",
              tree: shownTree,
              point: Option.some(new KeptAtOpen()),
              orphan: false,
            },
          ],
        },
      ])
    },
  )

  it(
    "shows an unresolved ref with no tree, an orphan unless the log " +
      "names it (review 2 F2)",
    () => {
      const log = [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")]
      const refs = [
        new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
        new UnresolvedRef({ ref: "refs/tarlatan/s-1/open" }),
      ]
      expect(keptRefsBySession(refs, log)).toEqual([
        {
          sessionId: "s-1",
          refs: [
            {
              ref: "refs/tarlatan/s-1/op-1/end",
              tree: Option.none(),
              point: Option.some(new KeptAtEnd({ opId: opId(1) })),
              orphan: true,
            },
            {
              ref: "refs/tarlatan/s-1/open",
              tree: Option.none(),
              point: Option.some(new KeptAtOpen()),
              orphan: false,
            },
          ],
        },
      ])
    },
  )

  it(
    "marks every ref an orphan when the log names none, and lists " +
      "nothing when git lists nothing",
    () => {
      expect(keptRefsBySession([listed("refs/tarlatan/s-9/odd")], [])).toEqual([
        {
          sessionId: "s-9",
          refs: [
            {
              ref: "refs/tarlatan/s-9/odd",
              tree: shownTree,
              point: Option.none(),
              orphan: true,
            },
          ],
        },
      ])
      expect(
        keptRefsBySession(
          [],
          [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")],
        ),
      ).toEqual([])
    },
  )
})
