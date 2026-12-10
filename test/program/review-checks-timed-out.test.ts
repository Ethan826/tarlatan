// The review brief's "Checks on this tree" with a check that timed out
// (dogfood-35 ruling 1): `checksOnTree` over only a timed-out check gives
// no section and reads no output file; a later completed check or a waiver
// of the tree stands, the check's output read once; a later timeout leaves
// the earlier completed check standing. New behavior for the first and
// last rows, failing on the base, which shows the timed-out check; the
// others are regression guards. Counterexample: the section built from the
// timed-out check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { TextEncoder } from "node:util"
import {
  type CheckEnding,
  Failed,
  Passed,
} from "../../src/domain/check-endings.ts"
import { CheckCommandRecorded } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import type { CheckRecord } from "../../src/features/check-record.ts"
import { checksOnTree } from "../../src/program/review-checks.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { configured, waiverOf } from "../features/check-gate-fixtures.ts"
import { treeA } from "../features/session-fixtures.ts"
import {
  endedWith,
  one,
  timedCheckOf,
  timedOut,
  zero,
} from "../features/check-timed-out-fixtures.ts"

/** Every output file's bytes. */
const output = new TextEncoder().encode("built\n")

/** The output file of check `op`'s entry `index`. */
const pathOf = (op: string, index: number) =>
  `/state/${op}.check.${String(index)}.output`

/** Entry `index` of check `op`, ended with `ending`, with its output. */
const withOutput = (op: string, index: number, ending: CheckEnding) =>
  new CheckCommandRecorded({
    opId: OpId.make(op),
    index,
    name: "test",
    argv: ["true"],
    ending,
    durationMs: 10,
    outputFile: Option.some(pathOf(op, index)),
    outputDigest: Option.some(Sha256.make(sha256Of(output))),
  })

/** Check `op` of tree A, its one entry ending `ending`, ended `outcome`. */
const checkOf = (
  op: string,
  ending: CheckEnding,
  outcome: Failed | Passed,
): CheckRecord => ({
  ...timedCheckOf(op, treeA, [], Option.none()),
  entries: [withOutput(op, 0, ending)],
  ended: Option.some(endedWith(op, outcome)),
})

/** The brief's section input over `items`, with the paths read. */
const sectionOver = (items: Parameters<typeof configured>[0]) =>
  Effect.gen(function* () {
    const reads: Array<string> = []
    const read = (path: string) =>
      Effect.sync(() => {
        reads.push(path)
        return Option.some(output)
      })
    const section = yield* checksOnTree(read, configured(items), treeA)
    return { section, reads }
  })

/** A check whose command timed out, recorded `Failed`. */
const timedOutCheck = checkOf("ck-1", timedOut, new Failed())

describe("Checks on this tree with a timed-out check (dogfood-35)", () => {
  it.effect("gives no section and reads nothing for a timeout alone", () =>
    Effect.gen(function* () {
      const { section, reads } = yield* sectionOver([timedOutCheck])
      expect(section).toEqual(Option.none())
      expect(reads).toEqual([])
    }),
  )

  it.effect("shows a later completed check, its output read once", () =>
    Effect.gen(function* () {
      const later = checkOf("ck-2", one, new Failed())
      const { section, reads } = yield* sectionOver([timedOutCheck, later])
      expect(Option.getOrUndefined(section)).toMatchObject({
        _tag: "CheckedTree",
        entries: [{ entry: { opId: "ck-2", ending: one } }],
      })
      expect(reads).toEqual([pathOf("ck-2", 0)])
    }),
  )

  it.effect("shows a later waiver", () =>
    Effect.gen(function* () {
      const waiver = waiverOf("ck-2", treeA)
      const { section } = yield* sectionOver([timedOutCheck, waiver])
      expect(Option.getOrUndefined(section)).toMatchObject({
        _tag: "WaivedTree",
        waived: { opId: "ck-2" },
      })
    }),
  )

  it.effect("keeps the earlier completed check after a later timeout", () =>
    Effect.gen(function* () {
      const earlier = checkOf("ck-0", zero, new Passed())
      const { section, reads } = yield* sectionOver([earlier, timedOutCheck])
      expect(Option.getOrUndefined(section)).toMatchObject({
        _tag: "CheckedTree",
        entries: [{ entry: { opId: "ck-0", ending: zero } }],
      })
      expect(reads).toEqual([pathOf("ck-0", 0)])
    }),
  )
})
