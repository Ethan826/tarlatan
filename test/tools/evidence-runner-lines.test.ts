// evidence.py against the lines that the mutant runner really prints, and
// the files that a run leaves (review mycc2osp-lfqmmt, F3 and F5). The
// expected `lines` are written out here, not taken from the fixture: three
// spaces after `MUTANT ok`, and the test file's name without its folder, as
// runner.py prints them. A run of the script, which imports its parts from
// modules beside it, leaves no `__pycache__` in tools/coordinator, even when
// the environment lets Python write bytecode: an untracked file there makes
// `tl` refuse the next launch as Drift. Counterexamples: expected lines that
// share the fixture's mistake; a script that writes bytecode.
import { existsSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  closeCall,
  evidenceRun,
  goodOutputs,
  reviewCall,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }

/** Where Python would write the bytecode of evidence.py's modules. */
const bytecode = `${process.cwd()}/tools/coordinator/__pycache__`

/** The lines of a run with the control and one fault, written out. */
const printed = {
  check: "check.out",
  required: [
    {
      name: "m1",
      output: "m1.out",
      lines: [
        "RESULT completed success",
        "MUTANT ok   control SURVIVED",
        "MUTANT ok   m1 KILLED a.test.ts",
      ],
    },
  ],
}

/** The review and the close launch on the lines as the runner prints them. */
const printedChecked = (scratch: Scratch) => {
  for (const [command, call] of [
    ["review", reviewCall],
    ["close", closeCall],
  ] as const) {
    const { run, writes } = evidenceRun(scratch, command, {
      evidence: printed,
      outputs: goodOutputs,
      tl: answers(true),
    })
    expect(run.stderr).toBe("")
    expect(run.status).toBe(0)
    expect(writes.at(-1)).toEqual(call)
  }
}

/** Every command leaves no bytecode beside the script. */
const noBytecodeChecked = (scratch: Scratch) => {
  for (const command of ["record", "review", "close"]) {
    const { run } = evidenceRun(scratch, command, {
      evidence: printed,
      outputs: goodOutputs,
      tl: answers(true),
      env: { PYTHONDONTWRITEBYTECODE: "" },
    })
    expect(run.status).toBe(0)
    expect(existsSync(bytecode)).toBe(false)
  }
}

describe("evidence.py and the runner's own lines (review F3, F5)", () => {
  it.effect(
    "launches on the lines that ci_mutants.py prints",
    () => withScratch(printedChecked),
    scriptMillis,
  )
  it.effect(
    "leaves no __pycache__ beside the script",
    () => withScratch(noBytecodeChecked),
    scriptMillis,
  )
})
