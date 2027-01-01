// `evidence.py review` when no gate review is owed (dogfood-58 ruling 7,
// fact 5): it runs exactly `review --waive --attest`, although the evidence
// names outputs of another tree, and opens none of them. Each output is a
// named pipe with no writer, so a script that opens one waits, and the test
// fails at its time limit. `gateOwed` is read with and without the key
// `_id`. Counterexample: outputs opened and their errors ignored.
import { spawnSync } from "node:child_process"
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  evidenceRun,
  goodEvidence,
  nextJson,
  option,
  reviewCall,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** Makes a named pipe at `path`. */
const fifoMade = (path: string) => {
  const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
  expect(made.status).toBe(0)
}

/** `review` with every output a named pipe and `gateOwed` printed. */
const reviewedChecked = (withId: boolean) => (scratch: Scratch) => {
  for (const name of ["check.out", "m1.out"]) fifoMade(`${scratch.dir}/${name}`)
  const { run, writes } = evidenceRun(scratch, "review", {
    evidence: goodEvidence,
    outputs: {},
    tl: {
      ...answers(false),
      next: { stdout: nextJson(option(undefined, withId)) },
    },
  })
  expect(run.stderr).toBe("")
  expect(run.status).toBe(0)
  expect(writes).toEqual([reviewCall])
}

describe("evidence.py review with no gate review owed (fact 5)", () => {
  it.effect(
    "launches the review and opens no output",
    () => withScratch(reviewedChecked(false)),
    scriptMillis,
  )
  it.effect(
    "reads gateOwed with the key _id",
    () => withScratch(reviewedChecked(true)),
    scriptMillis,
  )
})
