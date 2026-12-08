// What the review keeps of a check's output file (correction finding F3):
// after hashing the whole file, only its bounded tail and whether it was
// cut, as bytes of its own, so no entry holds the whole file's buffer until
// the brief is rendered. Counterexamples: the whole archive kept per
// entry; a tail that is a view into the file's buffer.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Match, Option } from "effect"
import { TextEncoder } from "node:util"
import { Exited } from "../../src/domain/check-endings.ts"
import { CheckCommandRecorded } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  type OutputTail,
  tailMaxBytes,
} from "../../src/format/brief-check-tail.ts"
import type { ChecksOnTree } from "../../src/format/brief-checks.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { checksOnTree } from "../../src/program/review-checks.ts"
import { checkOf, configured, passed } from "../features/check-gate-fixtures.ts"
import { treeA } from "../features/session-fixtures.ts"

/** The output file's path. */
const path = "/state/checks/c1/test.out"

/** 2,000 lines of 20 bytes or so. */
const lines = Arr.map(Arr.range(1, 2000), (n) => `output line ${String(n)}\n`)

/** An output past both tail bounds. */
const output = new TextEncoder().encode(Arr.join(lines, ""))

/** The entry of check `c1` that names {@link output} with its digest. */
const entry = new CheckCommandRecorded({
  opId: OpId.make("c1"),
  index: 0,
  name: "test",
  argv: ["bun", "run", "test"],
  ending: new Exited({ code: 0 }),
  durationMs: 5,
  outputFile: Option.some(path),
  outputDigest: Option.some(Sha256.make(sha256Of(output))),
})

/** The regular-file read, finding {@link output} at {@link path} alone. */
const readRegularFile = (read: string) =>
  Effect.succeed(read === path ? Option.some(output) : Option.none())

/** The first entry's tail of a check standing, none for a waiver. */
const firstTail = (standing: ChecksOnTree): Option.Option<OutputTail> =>
  Match.value(standing).pipe(
    Match.tag("CheckedTree", (checked) =>
      Option.flatMap(Arr.head(checked.entries), (first) => first.output),
    ),
    Match.orElse(() => Option.none()),
  )

/** What the test asks of a kept tail. */
const keptOf = (tail: OutputTail) => ({
  cut: tail.cut,
  bounded: tail.bytes.byteLength <= tailMaxBytes,
  shared: tail.bytes.buffer === output.buffer,
  owned: tail.bytes.buffer.byteLength === tail.bytes.byteLength,
})

describe("the review keeps an output's tail alone (correction F3)", () => {
  it.effect("keeps the bounded tail as bytes of its own and the cut", () =>
    Effect.gen(function* () {
      const record = { ...checkOf("c1", treeA, passed), entries: [entry] }
      const standing = yield* checksOnTree(
        readRegularFile,
        configured([record]),
        treeA,
      )
      const kept = Option.map(Option.flatMap(standing, firstTail), keptOf)
      expect(kept).toEqual(
        Option.some({ cut: true, bounded: true, shared: false, owned: true }),
      )
    }),
  )
})
