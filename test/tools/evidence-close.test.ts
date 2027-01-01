// `evidence.py close` checks all the evidence before the close (dogfood-58
// ruling 7, facts 4 and 6): it refuses, exits 1 and writes nothing in every
// case in which `review` refuses before an owed gate review
// (evidence-cases.ts), although `next` says that no gate review is owed,
// and never asks `next`. With good evidence it runs exactly `session close
// --finished --attest`, once. Counterexample: a close that checks only the
// last review.
import { describe, expect, it } from "@effect/vitest"
import {
  type Evidence,
  gateRefusals,
  goodCases,
  lineRefusals,
  type Refused,
} from "./evidence-cases.ts"
import { answers, closeCall, evidenceRun } from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** `close` over `evidence`, with no gate review owed. */
const closed = (scratch: Scratch, evidence: Evidence) =>
  evidenceRun(scratch, "close", { ...evidence, tl: answers(false) })

/** Checks one refused case. */
const refusalChecked = (each: Refused) => (scratch: Scratch) => {
  const { run, calls, writes } = closed(scratch, each)
  expect(run.status).toBe(1)
  for (const words of each.says) expect(run.stderr).toContain(words)
  expect(calls.map((call) => call[0])).toEqual(["status"])
  expect(writes).toEqual([])
}

/** Checks that good evidence closes once. */
const closeChecked = (each: Evidence) => (scratch: Scratch) => {
  const { run, writes } = closed(scratch, each)
  expect(run.stderr).toBe("")
  expect(run.status).toBe(0)
  expect(writes).toEqual([closeCall])
}

describe("evidence.py close checks all the evidence (facts 4 and 6)", () => {
  for (const each of [...gateRefusals, ...lineRefusals])
    it.effect(
      `refuses ${each.name}`,
      () => withScratch(refusalChecked(each)),
      scriptMillis,
    )
  for (const each of goodCases)
    it.effect(
      `closes once with ${each.name}`,
      () => withScratch(closeChecked(each)),
      scriptMillis,
    )
})
