// `task status` lists the path's task rulings beside its reviews
// (dogfood-18 owner ruling 11): each with its digest, `in force` or
// `superseded by T<n>`, its settled ids and its text, in numeric id order,
// in text and JSON, for any spelling of the path; a ruling at a digest no
// review has is listed, another path's is not, and a missing file still
// shows its rulings. Rulings recorded under another letter case of the
// path are listed too, so an exact-case lookup fails here (finding F5 of
// review mx90rkny-dpies1), and each settled id is quoted, so a finding id
// holding a space cannot read as two ids (finding F2).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { rmSync, symlinkSync, writeFileSync } from "node:fs"
import { basename, dirname } from "node:path"
import { TaskRulingId } from "../../src/domain/ids.ts"
import type { TaskStatusReport } from "../../src/domain/task-review.ts"
import { TaskRulingShown } from "../../src/domain/task-rulings.ts"
import {
  renderTaskStatus,
  TaskStatusJson,
} from "../../src/format/task-status.ts"
import { taskStatusOf } from "../../src/program/task-status.ts"
import { digestA, digestB, ruling } from "../features/task-ruling-fixtures.ts"
import { type Harness, withHarness } from "./session-harness.ts"
import { append } from "./session-steps.ts"
import { statusContext } from "./task-review-fixtures.ts"
import { digestNow, resolved, seededReview } from "./task-ruling-fixtures.ts"

const t = (n: number) => TaskRulingId.make(`T${String(n)}`)

/** The resolved task path with its file name in upper case: the same file on a case-insensitive volume. */
const upperSpelling = (path: string) =>
  `${dirname(path)}/${basename(path).toUpperCase()}`

/** The ids recorded under the upper-case spelling. */
const upperIds: ReadonlyArray<number> = [2, 9]

/** The spelling ruling `id` is recorded under. */
const spellingOf = (path: string, id: number) =>
  Arr.contains(upperIds, id) ? upperSpelling(path) : path

/**
 * A recorded review op-1 of the path at its current digest with finding
 * F1; T1 superseded by T2, which settles op-1:F1, then T3 to T10 at digest
 * B, which no review has; T2 and T9 under the upper-case spelling; and T1
 * of another path. The review sits beside the rulings, so a report that
 * dropped reviews whenever rulings exist fails (finding F3 of review
 * mx91kr17-de631f).
 */
const seeded = (harness: Harness) => {
  const path = resolved(harness.taskFile)
  const other = `${harness.dir}/other.md`
  writeFileSync(other, "Another task.\n")
  return Effect.andThen(
    seededReview(harness, "op-1", path, digestNow(harness.taskFile), ["F1"]),
    append(harness, [
      ruling({ id: 1, path, digest: digestA, text: "First." }),
      ruling({ id: 1, path: resolved(other), text: "Another path's." }),
      ruling({
        id: 2,
        path: spellingOf(path, 2),
        digest: digestA,
        supersedes: 1,
        settles: ["op-1:F1"],
        text: "Second.",
      }),
      ...Arr.map(Arr.range(3, 10), (id) =>
        ruling({
          id,
          path: spellingOf(path, id),
          digest: digestB,
          text: `Ruling ${String(id)}.`,
        }),
      ),
    ]),
  )
}

/** The digests of a parsed report, each with its reviews' op ids. */
const DigestFields = Schema.Struct({
  digests: Schema.Array(
    Schema.Struct({
      sha256: Schema.String,
      reviews: Schema.Array(Schema.Struct({ opId: Schema.String })),
    }),
  ),
})

/**
 * The seeded review is shown beside the rulings, in the report, its text
 * and its JSON, under the current digest alone: digest B, which only
 * rulings have, gets no digest entry, though its rulings are listed.
 */
const reviewBesideRulings = (
  harness: Harness,
  report: TaskStatusReport,
  text: string,
  parsed: unknown,
) =>
  Effect.gen(function* () {
    const current = digestNow(harness.taskFile)
    expect(
      Arr.map(report.digests, (digest) => [
        digest.sha256,
        Arr.map(digest.reviews, (review) => review.opId),
      ]),
    ).toEqual([[current, ["op-1"]]])
    expect(text).toContain(
      `digest ${current} current\n  review op-1 ChangesRequested usable findings 1 `,
    )
    expect(text).not.toContain(`\ndigest ${digestB}`)
    expect(text).toContain(`ruling T3 digest ${digestB} in force`)
    const fields = yield* Schema.decodeUnknownEffect(DigestFields)(parsed)
    expect(fields.digests).toEqual([
      { sha256: current, reviews: [{ opId: "op-1" }] },
    ])
  })

/** Every ruling the report must show, complete, in numeric order. */
const expectedShown: ReadonlyArray<TaskRulingShown> = [
  new TaskRulingShown({
    rulingId: t(1),
    taskSha256: digestA,
    supersededBy: Option.some(t(2)),
    settles: [],
    text: "First.",
  }),
  new TaskRulingShown({
    rulingId: t(2),
    taskSha256: digestA,
    supersededBy: Option.none(),
    settles: ["op-1:F1"],
    text: "Second.",
  }),
  ...Arr.map(
    Arr.range(3, 10),
    (id) =>
      new TaskRulingShown({
        rulingId: t(id),
        taskSha256: digestB,
        supersededBy: Option.none(),
        settles: [],
        text: `Ruling ${String(id)}.`,
      }),
  ),
]

/** Every ruling's three text lines, written out here, in numeric order. */
const expectedText = Arr.join(
  [
    `ruling T1 digest ${digestA} superseded by T2\n  settles: none\n  text: First.`,
    `ruling T2 digest ${digestA} in force\n  settles: "op-1:F1"\n  text: Second.`,
    ...Arr.map(
      Arr.range(3, 10),
      (id) =>
        `ruling T${String(id)} digest ${digestB} in force\n  settles: none\n  text: Ruling ${String(id)}.`,
    ),
  ],
  "\n",
)

/** The JSON fields of each expected ruling that are plain strings or string arrays, as the encoded report must hold them. */
const expectedJsonFields = Arr.map(expectedShown, (shown) => ({
  rulingId: shown.rulingId,
  taskSha256: shown.taskSha256,
  settles: shown.settles,
  text: shown.text,
}))

/** The report encoded as `--json` prints it, parsed back to a plain value. */
const encodedReport = (report: typeof TaskStatusJson.Type) =>
  Effect.map(
    Schema.encodeUnknownEffect(TaskStatusJson)(report),
    (encoded): unknown => JSON.parse(JSON.stringify(encoded)),
  )

/** The `rulings` entries of a parsed report, each narrowed to the string fields compared. */
const RulingFields = Schema.Struct({
  rulings: Schema.Array(
    Schema.Struct({
      rulingId: Schema.String,
      taskSha256: Schema.String,
      settles: Schema.Array(Schema.String),
      text: Schema.String,
    }),
  ),
})

const listedThroughLink = (harness: Harness) =>
  Effect.gen(function* () {
    yield* seeded(harness)
    const link = `${harness.dir}/link.md`
    symlinkSync(harness.taskFile, link)
    const report = yield* taskStatusOf(statusContext(harness), link)
    expect(report.rulings).toEqual(expectedShown)
    const text = renderTaskStatus(report)
    expect(text.endsWith(`\n${expectedText}`)).toBe(true)
    expect(text).not.toContain("Another path's.")
    const parsed = yield* encodedReport(report)
    const fields = yield* Schema.decodeUnknownEffect(RulingFields)(parsed)
    expect(
      Arr.map(fields.rulings, ({ rulingId, taskSha256, settles, text }) => ({
        rulingId,
        taskSha256,
        settles,
        text,
      })),
    ).toEqual(expectedJsonFields)
    const decoded = yield* Schema.decodeUnknownEffect(TaskStatusJson)(parsed)
    expect(decoded).toEqual(report)
    yield* reviewBesideRulings(harness, report, text, parsed)
  })

const missingFileListed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* seeded(harness)
    const path = resolved(harness.taskFile)
    rmSync(harness.taskFile, { recursive: false, force: false })
    const report = yield* taskStatusOf(statusContext(harness), path)
    expect(report.rulings).toEqual(expectedShown)
    expect(renderTaskStatus(report)).toContain("now: absent")
  })

/**
 * Finding F2: a ruling settling the one id `op-1:F1 op-2:F2` (finding
 * `F1 op-2:F2` of review `op-1`) and one settling `op-1:F1` and `op-2:F2`
 * render distinct settles lines, each id a JSON string.
 */
const settledIdsBounded = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* append(harness, [
      ruling({
        id: 1,
        path,
        settles: ["op-1:F1 op-2:F2"],
        text: "One id with a space.",
      }),
      ruling({
        id: 2,
        path,
        settles: ["op-1:F1", "op-2:F2"],
        text: "Two ids.",
      }),
    ])
    const text = renderTaskStatus(
      yield* taskStatusOf(statusContext(harness), path),
    )
    expect(text).toContain(
      '  settles: "op-1:F1 op-2:F2"\n  text: One id with a space.',
    )
    expect(text).toContain('  settles: "op-1:F1", "op-2:F2"\n  text: Two ids.')
  })

describe("task status's task rulings", () => {
  it.effect(
    "lists every ruling of the path, complete and in numeric order, in text and JSON, through a link and across letter case",
    () => withHarness({}, listedThroughLink),
  )
  it.effect("lists the rulings of a path whose file is gone", () =>
    withHarness({}, missingFileListed),
  )
  it.effect(
    "quotes each settled id, so one id holding a space differs from two ids",
    () => withHarness({}, settledIdsBounded),
  )
})
