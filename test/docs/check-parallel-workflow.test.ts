// Dogfood-57 ruling 8, fact 11: in `check.yml` and
// `check-parallel.yml` the default time limit of a test is 30 seconds.
// `check-parallel.yml` runs the suite in five shards, and each shard's
// command must pass the limit; check-workflow.test.ts asserts
// the same of `check.yml`. The test parses the workflow with Bun's YAML
// parser and decodes it with Schema. It also requires the job to run each
// matrix entry in a step that cannot be skipped. Counterexamples: one shard
// without the limit; a shard missing or listed twice; a step that runs
// something other than the matrix entry.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { readFileSync } from "node:fs"

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }

const workflowPath = `${process.cwd()}/.github/workflows/check-parallel.yml`

/** How many parts the workflow splits the suite into. */
const shardCount = 5

/** The command of every shard, in order. */
const shards = Arr.makeBy(
  shardCount,
  (index) =>
    `bun run test --testTimeout=30000 --shard=` +
    `${String(index + 1)}/${String(shardCount)}`,
)

/** A step, with the keys this test reads; others are ignored. */
const Step = Schema.Struct({
  run: Schema.optionalKey(Schema.String),
  if: Schema.optionalKey(Schema.Unknown),
  "continue-on-error": Schema.optionalKey(Schema.Unknown),
})

/** The workflow, down to the matrix and the steps of its one job. */
const Workflow = Schema.Struct({
  jobs: Schema.Struct({
    part: Schema.Struct({
      strategy: Schema.Struct({
        matrix: Schema.Struct({ run: Schema.Array(Schema.String) }),
      }),
      steps: Schema.Array(Step),
      if: Schema.optionalKey(Schema.Unknown),
      "continue-on-error": Schema.optionalKey(Schema.Unknown),
    }),
  }),
})

/** The workflow file could not be read or parsed. */
class ParallelUnreadable extends Schema.TaggedError<ParallelUnreadable>()(
  "ParallelUnreadable",
  { reason: Schema.String },
) {}

/** The one job, parsed from the workflow file and decoded. */
const partJob = Effect.gen(function* () {
  const parsed = yield* Effect.try({
    try: () => Bun.YAML.parse(readFileSync(workflowPath, "utf8")),
    catch: (cause) => new ParallelUnreadable({ reason: String(cause) }),
  })
  const workflow = yield* Schema.decodeUnknownEffect(Workflow)(parsed)
  return workflow.jobs.part
})

/** Whether `command` runs the suite, or a part of it. */
const runsTests = (command: string) => command.startsWith("bun run test")

/** Whether `step` runs the matrix entry. */
const runsMatrixEntry = (step: typeof Step.Type) =>
  step.run === "${{ matrix.run }}"

/** Whether `entry` could be skipped or have its failure hidden. */
const canBeSkipped = (entry: object) =>
  "if" in entry || "continue-on-error" in entry

describe("check-parallel.yml's time limit (dogfood-57 ruling 8)", () => {
  it.effect("every shard passes the limit, each shard once", () =>
    Effect.gen(function* () {
      const job = yield* partJob
      expect(job.strategy.matrix.run.filter(runsTests)).toEqual(shards)
    }),
  )

  it.effect("the job runs each matrix entry, and cannot skip it", () =>
    Effect.gen(function* () {
      const job = yield* partJob
      const steps = job.steps.filter(runsMatrixEntry)
      expect(steps).toHaveLength(1)
      expect(canBeSkipped(job)).toBe(false)
      expect(steps.some(canBeSkipped)).toBe(false)
    }),
  )
})
