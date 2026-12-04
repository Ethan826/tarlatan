// `session open` with `taskReview.required` (dogfood-18 owner rulings 4,
// 13 and 14): refused with `TaskNotReviewed`, publishing no task copy,
// keeping no ref and appending nothing, unless the task's path has a
// usable review at its current digest; an unsettled finding, another
// HEAD or a lone blocker finding still satisfies it. The recorded check
// then has `required` true and both HEADs.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readdirSync, writeFileSync } from "node:fs"
import { TaskReviewChecked } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Clients } from "../../src/domain/clients.ts"
import { TaskNotReviewed } from "../../src/domain/task-rulings.ts"
import { openSession } from "../../src/program/session-open.ts"
import {
  digestA,
  headA,
  intent,
  record,
} from "../features/task-ruling-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failsWith, tranche } from "./session-steps.ts"
import { digestNow, resolved } from "./task-ruling-fixtures.ts"

/** The harness's context with `taskReview.required` set. */
const requiring = (harness: Harness) => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    taskReview: { client: Clients.Codex, required: true },
  },
})

/** Opens a session on the harness's task with a review required. */
const openRequired = (harness: Harness) =>
  openSession(requiring(harness), { tranche, taskFile: harness.taskFile })

/**
 * A review `op` of the harness's task, at `digest` (the current one by default)
 * or of `path`.
 */
const reviewOf = (
  harness: Harness,
  op: string,
  options: { readonly digest?: typeof digestA; readonly path?: string } = {},
) =>
  intent({
    op,
    path: options.path ?? resolved(harness.taskFile),
    digest: options.digest ?? digestNow(harness.taskFile),
  })

/**
 * The seeds under which a required review is missing, each refused on its own.
 */
const missing: ReadonlyArray<
  readonly [string, (harness: Harness) => ReadonlyArray<ProjectEvent>]
> = [
  ["no review", () => []],
  ["only an incomplete intent", (harness) => [reviewOf(harness, "op-1")]],
  [
    "only an Unclassified record",
    (harness) => [
      reviewOf(harness, "op-1"),
      record("op-1", new Unclassified(), Option.none()),
    ],
  ],
  [
    "only a ChangesRequested record with no decoded findings",
    (harness) => [
      reviewOf(harness, "op-1"),
      record("op-1", new ChangesRequested(), Option.none()),
    ],
  ],
  [
    "a usable review only at an earlier digest",
    (harness) => [
      reviewOf(harness, "op-1", { digest: digestA }),
      record("op-1", new Success(), Option.some([])),
    ],
  ],
  [
    "a usable review only of another path with the same bytes",
    (harness) => {
      const twin = `${harness.dir}/twin.md`
      writeFileSync(twin, "Add a greeting.\n")
      return [
        reviewOf(harness, "op-1", { path: resolved(twin) }),
        record("op-1", new Success(), Option.some([])),
      ]
    },
  ],
]

const refusedWith =
  (seed: (harness: Harness) => ReadonlyArray<ProjectEvent>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const seeded = seed(harness)
      if (Arr.isReadonlyArrayNonEmpty(seeded)) yield* append(harness, seeded)
      const before = yield* eventsOf(harness)
      const exit = yield* Effect.exit(openRequired(harness))
      failsWith(
        exit,
        (error) =>
          Schema.is(TaskNotReviewed)(error) &&
          error.taskPath === resolved(harness.taskFile) &&
          error.taskSha256 === digestNow(harness.taskFile),
      )
      expect(yield* eventsOf(harness)).toEqual(before)
      expect(
        readdirSync(harness.dir).filter((name) => name.endsWith(".task.md")),
      ).toEqual([])
      expect(harness.trace).toEqual([])
      expect(harness.keeperCalls).toEqual([])
    })

const satisfiedBy =
  (outcome: ChangesRequested | Success, findings: ReadonlyArray<string>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* append(harness, [
        reviewOf(harness, "op-1"),
        record("op-1", outcome, Option.some(findings)),
      ])
      yield* openRequired(harness)
      const checks = Arr.filter(
        yield* eventsOf(harness),
        Schema.is(TaskReviewChecked),
      )
      expect(
        Arr.map(checks, (check) => [
          check.review,
          check.headNow,
          check.required,
          check.unsettled,
        ]),
      ).toEqual([
        [
          Option.some({
            opId: OpId.make("op-1"),
            headRevision: headA,
            outcome,
          }),
          harness.base,
          true,
          Arr.map(findings, (id) => `op-1:${id}`),
        ],
      ])
    })

describe("session open with a review required", () => {
  it.effect.each(Arr.map(missing, ([name, seed]) => ({ name, seed })))(
    "refuses with TaskNotReviewed, writing nothing, given $name",
    ({ seed }) => withHarness({}, refusedWith(seed)),
  )
  it.effect("opens with a Success review", () =>
    withHarness({}, satisfiedBy(new Success(), [])),
  )
  it.effect(
    "opens with a ChangesRequested review with an unsettled finding at " +
      "another HEAD",
    () => withHarness({}, satisfiedBy(new ChangesRequested(), ["F1"])),
  )
  it.effect(
    "opens with a review whose only finding is a blocker (ruling 13)",
    () => withHarness({}, satisfiedBy(new ChangesRequested(), ["BLOCKED"])),
  )
})
