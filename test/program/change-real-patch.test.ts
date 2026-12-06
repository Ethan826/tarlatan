// `tl change` after a usable implementation over a real repository
// (dogfood-22 owner rulings 10 and 11, task review F11). Fifty-three
// paths differ: `review` is refused with `Drift` naming the first fifty in
// git's order and three beyond. The change then appends exactly
// [`SnapshotKept(KeptAtChange)`, `ChangeRecorded`] after publishing the
// patch, whose bytes equal `git diff-tree -r -p --binary --no-renames
// <from> <to>` as the test runs it: a Latin-1 file makes the patch text
// not UTF-8 (with no NUL), and a binary file's patch exists only with
// `--binary`. Its digest, `from`, `to` and paths belong to those two trees;
// its printed result is the JSON written out here; and `review` then runs,
// its start being the change's `to`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { TextDecoder, TextEncoder } from "node:util"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { ChangeLogged } from "../../src/program/change.ts"
import { review } from "../../src/program/review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  keptOf,
  launchedAt,
  snapshotNow,
} from "./back-up-repository-fixtures.ts"
import {
  type AtAppend,
  changedObserving,
  changesKept,
  changesLogged,
  gitBytesByTest,
  holdsBytes,
  patchByTest,
  reasonsOf,
  written,
} from "./change-real-fixtures.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { logBatch, published, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { type TraceEntry } from "./session-tracing.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** `café` and a line feed in Latin-1: not UTF-8, and no NUL. */
const latin1 = Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x0a])

/** Bytes git judges binary: they hold NUL. */
const binary = Uint8Array.from([0x00, 0x01, 0x02, 0xff, 0x00, 0x0a])

/** An index as two digits. */
const pad = (index: number) => String(index).padStart(2, "0")

/** The fifty added files under `many/`. */
const many = Arr.makeBy(50, (index) => `many/f${pad(index)}.txt`)

/** Every differing path in git's order, with its status. */
const expectedPaths = [
  { path: "data.bin", status: PathChangeStatuses.Added },
  { path: "greeting.txt", status: PathChangeStatuses.Modified },
  { path: "latin1.txt", status: PathChangeStatuses.Added },
  ...many.map((path) => ({ path, status: PathChangeStatuses.Added })),
]

/** The hand edits: 53 paths beside the implementer's greeting. */
const handEdits = (harness: Harness) => {
  written(harness, "data.bin", binary)
  written(harness, "greeting.txt", "Hello, by hand.\n")
  written(harness, "latin1.txt", latin1)
  many.forEach((path) => {
    written(harness, path, `${path}\n`)
  })
}

/** An event's tag alone: decoding drops every other field. */
const TagOnly = Schema.Struct({ _tag: Schema.String })

/**
 * A trace entry with each logged event cut down to its tag, the shape
 * `logBatch` expects, so the whole trace compares exactly (dogfood-22
 * correction finding 7); the full events are checked after it.
 */
const tagsOnly = (entry: TraceEntry) => ({
  kind: entry.kind,
  items:
    entry.kind === "log"
      ? entry.items.map((item) =>
          Option.getOrElse(
            Schema.decodeUnknownOption(TagOnly)(item),
            () => item,
          ),
        )
      : entry.items,
})

/** A decoder that throws on bytes that are not UTF-8. */
const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** The UTF-8 bytes of `text`. */
const bytesOf = (text: string) => new TextEncoder().encode(text)

/** The paths the test's own `diff-tree` names between two trees. */
const namesByTest = (harness: Harness, from: string, to: string) => {
  const args = [
    "diff-tree",
    "-r",
    "-z",
    "--name-only",
    "--no-renames",
    from,
    to,
  ]
  const names = strict.decode(gitBytesByTest(harness, args)).split("\0")
  return names.filter((name) => name.length > 0)
}

const loggedAfterImplement = () =>
  withHarness({ repository: true }, (harness) =>
    Effect.gen(function* () {
      yield* afterImplement(harness)
      const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
      const end = yield* keptOf(
        harness,
        "end",
        Option.some(implementation.opId),
      )
      handEdits(harness)
      const found = yield* snapshotNow(harness)
      const reviewing = review(harness.context, { waive: true, attest: true })
      expect(yield* reasonsOf(reviewing)).toMatchObject([
        {
          _tag: "Drift",
          current: end.tree,
          found,
          paths: expectedPaths.slice(0, 50),
          pathsBeyond: 3,
        },
      ])
      harness.trace.length = 0
      const seen: Array<AtAppend> = []
      const logged = yield* changedObserving(
        harness,
        seen,
        "Fixed the greeting by hand.",
      )
      expect(harness.trace.map(tagsOnly)).toEqual([
        published(`${logged.opId}.change.patch`),
        logBatch("SnapshotKept", "ChangeRecorded"),
      ])
      // F4 of review mxbokj7h-fa2gsv: when the batch reaches the append,
      // the real change ref already resolves to `to` and the patch is
      // already published at its recorded digest.
      expect(seen).toHaveLength(1)
      const [entry] = seen
      expect(entry?.change.opId).toBe(logged.opId)
      expect(entry?.refTree).toBe(found)
      expect(entry?.patchDigest).toEqual(Option.some(entry?.change.patchDigest))
      expect(logged).toEqual(
        new ChangeLogged({
          opId: logged.opId,
          from: end.tree,
          to: found,
          paths: expectedPaths,
        }),
      )
      yield* recordMatchesTrees(harness, logged)
      expect(yield* printed(ChangeLogged, Effect.succeed(logged))).toBe(
        JSON.stringify(
          {
            _tag: "ChangeLogged",
            opId: logged.opId,
            from: end.tree,
            to: found,
            paths: expectedPaths,
          },
          null,
          2,
        ),
      )
      yield* reviewed(harness, codexReviewClean)
      const reviewer = yield* launchedAt(harness, Roles.Reviewer, 0)
      const start = yield* keptOf(harness, "start", Option.some(reviewer.opId))
      expect(start.tree).toBe(found)
    }),
  )

/**
 * The recorded change and its kept tree against the two trees: the patch
 * file's bytes are the test's own `diff-tree` output, its digest theirs,
 * and the paths those the test's `diff-tree` names.
 */
const recordMatchesTrees = (harness: Harness, logged: ChangeLogged) =>
  Effect.gen(function* () {
    const [change] = yield* changesLogged(harness)
    const [kept] = yield* changesKept(harness)
    expect(kept).toMatchObject({ tree: logged.to })
    expect(change).toMatchObject({
      opId: logged.opId,
      from: logged.from,
      to: logged.to,
      paths: expectedPaths,
    })
    const bytes = readFileSync(change?.patchFile ?? "")
    const byTest = patchByTest(harness, logged.from, logged.to)
    expect(bytes.length).toBeGreaterThan(0)
    expect(bytes).toEqual(byTest)
    expect(holdsBytes(bytes, bytesOf("GIT binary patch"))).toBe(true)
    expect(holdsBytes(bytes, latin1)).toBe(true)
    expect(bytes.includes(0x00)).toBe(false)
    expect(() => strict.decode(bytes)).toThrow()
    expect(change?.patchDigest).toBe(
      createHash("sha256").update(bytes).digest("hex"),
    )
    expect(namesByTest(harness, logged.from, logged.to)).toEqual(
      expectedPaths.map((entry) => entry.path),
    )
  })

describe("tl change after a usable implementation, over real git", () => {
  it.effect(
    "publishes git's patch byte for byte, appends the change, and review runs",
    loggedAfterImplement,
    repositoryHarnessMillis,
  )
})
