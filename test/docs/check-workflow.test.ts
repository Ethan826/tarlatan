// Dogfood-39 ruling 6 (audit F4): `land.yml` lands `assisted` on `main`
// once the `check` job succeeds, so that job must build the docs. The test
// parses `.github/workflows/check.yml` with Bun's YAML parser (no text
// search), decodes it with Schema, and asserts the check job's `run` steps
// include `bun run check`, `bun run docs` and `bun run test`, once each and
// in that order, and that neither the job nor any of those steps has an
// `if` or a `continue-on-error`, either of which would let the job succeed
// with the docs unbuilt. Counterexamples: `docs` missing, after `test` or
// in another job; a docs step with `if: false` or `continue-on-error:
// true`. New behavior; at the base the job runs no `bun run docs`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readFileSync } from "node:fs"

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }

const workflowPath = `${process.cwd()}/.github/workflows/check.yml`

/** The commands the job must run, in this order (AGENTS.md). */
const gates = ["bun run check", "bun run docs", "bun run test"]

/** The keys that let a step or a job pass without its work succeeding. */
const skippable = { if: Schema.Unknown, "continue-on-error": Schema.Unknown }

/** A step, with the keys this test reads; others are ignored. */
const Step = Schema.Struct({
  run: Schema.optionalKey(Schema.String),
  if: Schema.optionalKey(skippable.if),
  "continue-on-error": Schema.optionalKey(skippable["continue-on-error"]),
})

/** The workflow, down to the check job's steps. */
const Workflow = Schema.Struct({
  jobs: Schema.Struct({
    check: Schema.Struct({
      steps: Schema.Array(Step),
      if: Schema.optionalKey(skippable.if),
      "continue-on-error": Schema.optionalKey(skippable["continue-on-error"]),
    }),
  }),
})

/** The workflow file could not be read or parsed. */
class YamlUnreadable extends Schema.TaggedError<YamlUnreadable>()(
  "YamlUnreadable",
  { reason: Schema.String },
) {}

/** The check job, parsed from the workflow file and decoded. */
const checkJob = Effect.gen(function* () {
  const parsed = yield* Effect.try({
    try: () => Bun.YAML.parse(readFileSync(workflowPath, "utf8")),
    catch: (cause) => new YamlUnreadable({ reason: String(cause) }),
  })
  const workflow = yield* Schema.decodeUnknownEffect(Workflow)(parsed)
  return workflow.jobs.check
})

type Step = typeof Step.Type

/** Whether `key` could skip a step or a job or hide its failure. */
const isSkippable = (key: string) => Object.keys(skippable).includes(key)

/** The keys of `entry` that could skip it or hide its failure. */
const skippableKeys = (entry: object) => Object.keys(entry).filter(isSkippable)

/** A step's command, as a list of none or one. */
const runOf = (step: Step) => (step.run === undefined ? [] : [step.run])

/** Whether `run` is one of the gates. */
const isGate = (run: string) => gates.includes(run)

/** Whether `step` runs one of the gates. */
const runsGate = (step: Step) => step.run !== undefined && isGate(step.run)

describe("check.yml builds the docs (dogfood-39 ruling 6)", () => {
  it.effect("runs check, docs and test, in that order, once each", () =>
    Effect.gen(function* () {
      const job = yield* checkJob
      const runs = job.steps.flatMap(runOf)
      expect(runs.filter(isGate)).toEqual(gates)
    }),
  )

  it.effect("neither the job nor a gate's step can be skipped", () =>
    Effect.gen(function* () {
      const job = yield* checkJob
      const gateSteps = job.steps.filter(runsGate)
      expect(gateSteps.flatMap(runOf)).toEqual(gates)
      expect({
        job: skippableKeys(job),
        steps: gateSteps.map(skippableKeys),
      }).toEqual({ job: [], steps: [[], [], []] })
    }),
  )
})
