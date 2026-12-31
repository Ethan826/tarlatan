// `tools/coordinator/runner.py`'s verdicts (dogfood-57 rulings 6 and 7,
// fact 8), started with python3 over a made-up subject, a stand-in `bun`
// first on PATH answering each run with a prepared Vitest report
// (runner-fixtures.ts). It exits 0 only when the control passes and every
// mutant is KILLED, and one failed assertion beside a different error is a
// kill; for a mutant that survives, a test file that does not load, a
// skipped test, failures none of them an `AssertionError`, a missing report
// and a control that fails, it reports that verdict and exits nonzero, and
// so it does for a surviving mutant between a passing control and a killed
// one (review my9kjgqb-l9h6k6 F6). The missing report follows a control
// that wrote one, so a report read again would hide it. That the files are
// put back is runner-bytes.test.ts.
// Counterexamples: an error counted as a kill; the report of the run
// before read again.
import { describe, expect, it } from "@effect/vitest"
import {
  type Answer,
  aTest,
  assertion,
  m1,
  passed,
  ran,
  runnerOver,
  skipped,
  typeError,
} from "./runner-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** The report lines of a control that passed and `m1` with `verdict`. */
const reported = (verdict: string, ok: boolean) => [
  "MUTANT ok   control SURVIVED",
  `MUTANT ${ok ? "ok  " : "BAD "} m1 ${verdict}`,
  `MUTANT total 1 and a control; ${ok ? "0" : "1"} not as wanted`,
]

/** The control's passing run over `test/a.test.ts`. */
const controlPasses = ran([aTest], [passed], 0)

/** One case of fact 8: m1's answer, and the verdict line it gives. */
interface VerdictCase {
  readonly name: string
  readonly answer: Answer
  readonly verdict: string
  readonly ok: boolean
}

const verdicts: ReadonlyArray<VerdictCase> = [
  {
    name: "a failed assertion is a kill",
    answer: ran([aTest], [passed, assertion], 1),
    verdict: "KILLED a.test.ts",
    ok: true,
  },
  {
    name: "a failed assertion beside another error is a kill",
    answer: ran([aTest], [assertion, typeError], 1),
    verdict: "KILLED a.test.ts",
    ok: true,
  },
  {
    name: "a mutant that survives",
    answer: ran([aTest], [passed], 0),
    verdict: "SURVIVED",
    ok: false,
  },
  {
    name: "a test file that does not load",
    answer: ran([aTest], [], 1),
    verdict: "ERROR files run: ['test/a.test.ts']",
    ok: false,
  },
  {
    name: "a skipped test",
    answer: ran([aTest], [passed, skipped], 0),
    verdict: "ERROR a skipped test",
    ok: false,
  },
  {
    name: "failures none of them an AssertionError",
    answer: ran([aTest], [typeError], 1),
    verdict: "ERROR no assertion failed a.test.ts",
    ok: false,
  },
  {
    name: "a missing report, after a control that wrote one",
    answer: { report: null, exit: 1 },
    verdict: "ERROR no result file",
    ok: false,
  },
]

/** Checks one case of fact 8 in `scratch`. */
const verdictChecked = (each: VerdictCase) => (scratch: Scratch) => {
  const answers = [controlPasses, each.answer]
  const { run, lines } = runnerOver(scratch, [m1], answers)
  expect(lines).toEqual(reported(each.verdict, each.ok))
  expect(run.status === 0).toBe(each.ok)
}

/** Checks that a failing control fails the run, its mutant killed. */
const controlChecked = (scratch: Scratch) => {
  const killed = ran([aTest], [assertion], 1)
  const { run, lines } = runnerOver(scratch, [m1], [killed, killed])
  expect(lines).toEqual([
    "MUTANT BAD  control KILLED a.test.ts",
    "MUTANT ok   m1 KILLED a.test.ts",
    "MUTANT total 1 and a control; 1 not as wanted",
  ])
  expect(run.status).not.toBe(0)
}

/** A second fault in `src/a.ts`, which the tests let survive below. */
const m2 = { ...m1, name: "m2", find: "b = 2", replace: "b = 9" }

/**
 * Checks a passing control, then a mutant that survives, then one killed:
 * each verdict reported, and the exit nonzero for the one in the middle,
 * so every row counts and not only the first and the last (review
 * my9kjgqb-l9h6k6 F6).
 */
const severalChecked = (scratch: Scratch) => {
  const answers = [controlPasses, controlPasses, ran([aTest], [assertion], 1)]
  const { run, lines } = runnerOver(scratch, [m2, m1], answers)
  expect(lines).toEqual([
    "MUTANT ok   control SURVIVED",
    "MUTANT BAD  m2 SURVIVED",
    "MUTANT ok   m1 KILLED a.test.ts",
    "MUTANT total 2 and a control; 1 not as wanted",
  ])
  expect(run.status).not.toBe(0)
}

describe("runner.py's verdicts (fact 8)", () => {
  for (const each of verdicts)
    it.effect(each.name, () => withScratch(verdictChecked(each)), scriptMillis)

  it.effect(
    "fails on a surviving mutant between a passing control and a kill",
    () => withScratch(severalChecked),
    scriptMillis,
  )

  it.effect(
    "fails when the control fails, every mutant killed",
    () => withScratch(controlChecked),
    scriptMillis,
  )
})
