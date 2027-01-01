// evidence.py takes `NaN`, `Infinity`, `-Infinity` and JSON nested too
// deeply for Python for text that is not JSON (dogfood-58 ruling 7, facts 2,
// 7 and 8; review myce92rh F1 and the coordinator's ruling R10). In `next
// --json` with `gateOwed` of None, each makes `review` refuse, although no
// gate is owed, and run no command that writes. In `status` and in the evidence
// file, a constant is refused in the same way. In what `check waive`
// prints, each leaves the tree unknown: `record` exits 1 after the write
// and says that the waiver is in the log. stderr has the script's own
// message and no traceback. Counterexample: Python's default reader, which
// accepts the constants and raises RecursionError.
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  checkRun,
  current,
  evidenceRun,
  goodEvidence,
  goodOutputs,
  mutantRun,
  option,
  other,
  passedNote,
  waive,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** The three constants that Python's JSON reader accepts by default. */
const constants = ["NaN", "Infinity", "-Infinity"]

/**
 * The depth of {@link deep}. Python 3.9 stops after about 1,000 levels. The
 * Python of GitHub's Ubuntu 26.04 image read 100,000 levels (run
 * 53082047975), because its limit is the size of the stack. A million levels
 * need more than the usual stack of 8 MB.
 */
const depth = 1_000_000

/** An array nested deeper than any Python that runs the script can read. */
const deep = `${"[".repeat(depth)}${"]".repeat(depth)}`

/** What `tl next --json` prints with no gate owed and `lines` as `value`. */
const nextWith = (value: string) =>
  `{"_tag":"NextSummary","gateOwed":${JSON.stringify(option(undefined))},` +
  `"lines":${value}}`

/** Outputs about another tree, which no check of the evidence accepts. */
const staleOutputs = {
  "check.out": checkRun(other, "success"),
  "m1.out": mutantRun(other),
}

/** Checks a refusal with the script's message and no traceback. */
const refusedWith = (ran: ReturnType<typeof evidenceRun>, says: string) => {
  expect(ran.run.status).toBe(1)
  expect(ran.run.stderr).toContain(`evidence.py refused: ${says}`)
  expect(ran.run.stderr).not.toContain("Traceback")
  expect(ran.writes).toEqual([])
}

/** `review` refuses stale evidence when `next` prints `value` in `lines`. */
const nextChecked = (value: string) => (scratch: Scratch) => {
  const ran = evidenceRun(scratch, "review", {
    evidence: goodEvidence,
    outputs: staleOutputs,
    tl: { ...answers(false), next: { stdout: nextWith(value) } },
  })
  refusedWith(ran, "tl next --json printed no JSON")
}

/** `record` refuses when `status` has Infinity beside the session. */
const statusChecked = (scratch: Scratch) => {
  const session = JSON.stringify({ currentTree: option(current) })
  const stdout = `{"report":{"state":{"session":${session}}},"x":Infinity}`
  const ran = evidenceRun(scratch, "record", {
    evidence: goodEvidence,
    outputs: goodOutputs,
    tl: { ...answers(false), status: { stdout } },
  })
  refusedWith(ran, "tl status printed no JSON")
}

/** Each command refuses an evidence file with NaN or nested too deeply. */
const evidenceChecked = (raw: string) => (scratch: Scratch) => {
  for (const command of ["record", "review", "close"]) {
    const ran = evidenceRun(scratch, command, {
      evidence: undefined,
      rawEvidence: raw,
      outputs: goodOutputs,
      tl: answers(true),
    })
    refusedWith(ran, "evidence:")
    expect(ran.run.stderr).toContain("is not a readable JSON file")
  }
}

/** `record` exits 1 after a waiver whose output has `value` in it. */
const waiverChecked = (value: string) => (scratch: Scratch) => {
  const stdout = `{"opId":"op-1","tree":"${current}","x":${value}}`
  const ran = evidenceRun(scratch, "record", {
    evidence: goodEvidence,
    outputs: goodOutputs,
    tl: { ...answers(false), check: { stdout } },
  })
  expect(ran.run.status).toBe(1)
  expect(ran.run.stderr).toContain("the waiver is in the log")
  expect(ran.run.stderr).toContain("its tree is unknown")
  expect(ran.run.stderr).not.toContain("Traceback")
  expect(ran.writes).toEqual([waive(passedNote(current))])
}

describe("evidence.py refuses NaN, Infinity and deep JSON (review F1)", () => {
  for (const each of constants)
    it.effect(
      `review: next --json with ${each}`,
      () => withScratch(nextChecked(each)),
      scriptMillis,
    )
  it.effect(
    "review: next --json nested too deeply",
    () => withScratch(nextChecked(deep)),
    scriptMillis,
  )
  it.effect(
    "record: status with Infinity",
    () => withScratch(statusChecked),
    scriptMillis,
  )
  it.effect(
    "each command: an evidence file with NaN",
    () => withScratch(evidenceChecked(`{"check":NaN,"required":[]}`)),
    scriptMillis,
  )
  it.effect(
    "each command: an evidence file nested too deeply",
    () => withScratch(evidenceChecked(`{"check":${deep},"required":[]}`)),
    scriptMillis,
  )
  it.effect(
    "record: a waiver with Infinity",
    () => withScratch(waiverChecked("Infinity")),
    scriptMillis,
  )
  it.effect(
    "record: a waiver nested too deeply",
    () => withScratch(waiverChecked(deep)),
    scriptMillis,
  )
})
