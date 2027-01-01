// evidence.py looks for a relative output in the folder that the system
// opens for the evidence file's path (dogfood-58 ruling 7; review mycg33ca
// F1). A link in place of the file itself is not tested. `link` points to
// `actual/child`, so `link/../evidence.json` is `actual/evidence.json`, and
// its `check.out` is the one in `actual`, which failed. The passing
// `check.out` beside `link` is not the evidence: `review` and `close` refuse
// and write nothing. Counterexample: a folder taken from the path's text
// after `link/..` is dropped from it.
import { mkdirSync, symlinkSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { answers, checkRun, current, evidenceRun } from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** Evidence with only the full checks, in `check.out` beside it. */
const evidence = { check: "check.out", required: [] }

/** `command` refuses the failed check that the evidence file names. */
const linkedChecked = (command: string) => (scratch: Scratch) => {
  mkdirSync(`${scratch.dir}/actual`)
  mkdirSync(`${scratch.dir}/actual/child`)
  symlinkSync("actual/child", `${scratch.dir}/link`)
  const { run, writes } = evidenceRun(scratch, command, {
    evidence,
    outputs: {
      "check.out": checkRun(current, "success"),
      "actual/check.out": checkRun(current, "failure"),
      "actual/evidence.json": JSON.stringify(evidence),
    },
    path: "link/../evidence.json",
    tl: answers(true),
  })
  expect(run.status).toBe(1)
  expect(run.stderr).toContain("check: the full checks did not pass")
  expect(writes).toEqual([])
}

describe("evidence.py reads outputs beside the evidence file", () => {
  for (const command of ["review", "close"])
    it.effect(
      `${command} refuses through a link and ..`,
      () => withScratch(linkedChecked(command)),
      scriptMillis,
    )
})
