// Dogfood-39 ruling 6 (audit F4): `land.yml` lands `assisted` on `main`
// once the `check` job succeeds, so that job must build the docs. The test
// parses `.github/workflows/check.yml` with Bun's YAML parser (no text
// search), decodes it with Schema, and asserts the check job's `run` steps
// include `bun run check`, `bun run docs` and `bun run test` with the time
// limit of dogfood-57 ruling 8, once each and in that order, and that
// neither the job nor any of those steps has an `if` or a
// `continue-on-error`, either of which would let the job succeed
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
const gates = [
  "bun run check",
  "bun run docs",
  "bun run test --testTimeout=30000",
]

/** The keys that let a step or a job pass without its work succeeding. */
const skippable = { if: Schema.Unknown, "continue-on-error": Schema.Unknown }

/** A step, with the keys this test reads; others are ignored. */
const Step = Schema.Struct({
  run: Schema.optionalKey(Schema.String),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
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

// Dogfood-49b2 ruling 4 (task review F8): after `bun run check`, the job
// writes the empty approvals manifest under the runner's temporary
// directory, then runs `bun run recursion` with
// TARLATAN_RECURSION_APPROVALS naming that file. Counterexamples: either
// step missing, before `check` or out of order; the variable unset or
// naming another file; either step with an `if` or a `continue-on-error`;
// a command that swallows its failure with `|| true`.

/** The manifest's path, as the shell and as the workflow expression. */
const manifestFile = "recursion-approvals.json"

/** The step that writes the empty manifest, exactly. */
const writeManifest =
  `printf '%s' '{"schemaVersion":1,"boundedRecursions":[]}' ` +
  `> "$RUNNER_TEMP/${manifestFile}"`

/** The audit's command. */
const recursion = "bun run recursion"

/** The index of the first step that runs `run`, or -1. */
const indexOf = (steps: ReadonlyArray<Step>, run: string) =>
  steps.findIndex((step) => step.run === run)

/** Whether a step was found. */
const isFound = (index: number) => index >= 0

/** Ascending numeric order. */
const ascending = (a: number, b: number) => a - b

/** Whether `step` writes the manifest or runs the audit. */
const isAuditStep = (step: Step) =>
  step.run === writeManifest || step.run === recursion

/** Whether `run` could swallow a failure with `||`. */
const swallows = (run: string) => run.includes("||")

/** The variable the audit step must set, to the written manifest. */
const auditEnvironment = {
  TARLATAN_RECURSION_APPROVALS: `\${{ runner.temp }}/${manifestFile}`,
}

describe("check.yml runs the recursion audit (dogfood-49b2 ruling 4)", () => {
  it.effect("writes the manifest, then audits with it, after check", () =>
    Effect.gen(function* () {
      const { steps } = yield* checkJob
      const order = [
        indexOf(steps, "bun run check"),
        indexOf(steps, writeManifest),
        indexOf(steps, recursion),
      ]
      expect(order.every(isFound)).toBe(true)
      expect([...order].sort(ascending)).toEqual(order)
      expect(steps[order[2] ?? -1]?.env).toEqual(auditEnvironment)
    }),
  )

  it.effect("neither step can be skipped or allowed to fail", () =>
    Effect.gen(function* () {
      const { steps } = yield* checkJob
      const audit = steps.filter(isAuditStep)
      const runs = audit.flatMap(runOf)
      expect(runs).toEqual([writeManifest, recursion])
      expect(audit.map(skippableKeys)).toEqual([[], []])
      expect(runs.filter(swallows)).toEqual([])
    }),
  )
})
