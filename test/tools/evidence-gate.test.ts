// `evidence.py review` before the gate review that `tl next` says is owed
// (dogfood-58 ruling 7, facts 3 and 4). It refuses, exits 1 and launches
// nothing for evidence of another tree in `check` or in an entry of
// `required`, a failed check, a check with a failed and a passed `RESULT`
// line, a successful mutant run in `check`, an output of ci-check.sh in
// `required`, and an entry whose file is missing, has `RESULT in_progress`
// or has two `tree` lines (evidence-cases.ts). With a failed check and two
// bad entries, the message names all three. It refuses too when one of the
// `lines` is missing, twice there, only part of a longer line, or differs
// in one byte. With good evidence it launches `review --waive --attest`
// once, with `required` empty, and with an entry that requires `RESULT
// completed failure`. Counterexamples: only the first entry checked; only
// `required` checked; a search for the text anywhere in the file.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import {
  type Evidence,
  gateRefusals,
  goodCases,
  lineRefusals,
  type Refused,
} from "./evidence-cases.ts"
import {
  answers,
  current,
  evidenceRun,
  goodEvidence,
  goodOutputs,
  nextJson,
  option,
  reviewCall,
  statusJson,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** `review` over `evidence` with the gate review owed. */
const reviewed = (scratch: Scratch, evidence: Evidence) =>
  evidenceRun(scratch, "review", { ...evidence, tl: answers(true) })

/** Checks one refused case. */
const refusalChecked = (each: Refused) => (scratch: Scratch) => {
  const { run, calls, writes } = reviewed(scratch, each)
  expect(run.status).toBe(1)
  for (const words of each.says) expect(run.stderr).toContain(words)
  expect(calls.map((call) => call[0])).toEqual(["status", "next"])
  expect(writes).toEqual([])
}

/** Checks that good evidence launches the review once. */
const launchChecked = (each: Evidence) => (scratch: Scratch) => {
  const { run, writes } = reviewed(scratch, each)
  expect(run.stderr).toBe("")
  expect(run.status).toBe(0)
  expect(writes).toEqual([reviewCall])
}

/** The gate owed, read from options with the key `_id`. */
const withIdsChecked = (scratch: Scratch) => {
  const { run, writes } = evidenceRun(scratch, "review", {
    evidence: goodEvidence,
    outputs: goodOutputs,
    tl: {
      ...answers(true),
      status: { stdout: statusJson(option(current, true)) },
      next: { stdout: nextJson(option(Clients.Claude, true)) },
    },
  })
  expect(run.status).toBe(0)
  expect(writes).toEqual([reviewCall])
}

describe("evidence.py review before an owed gate review (fact 3)", () => {
  for (const each of gateRefusals)
    it.effect(
      `refuses ${each.name}`,
      () => withScratch(refusalChecked(each)),
      scriptMillis,
    )
  for (const each of goodCases)
    it.effect(
      `launches once with ${each.name}`,
      () => withScratch(launchChecked(each)),
      scriptMillis,
    )
  it.effect(
    "reads options with the key _id",
    () => withScratch(withIdsChecked),
    scriptMillis,
  )
})

describe("evidence.py review needs each line exactly once (fact 4)", () => {
  for (const each of lineRefusals)
    it.effect(
      `refuses ${each.name}`,
      () => withScratch(refusalChecked(each)),
      scriptMillis,
    )
})
