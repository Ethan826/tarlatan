// `evidence.py record` writes the note that the run's output supports
// (dogfood-58 ruling 7, fact 1). Over an output in the form that
// ci-check.sh prints, it runs exactly one command that writes, `check
// waive --note <note>`, with the whole argument list in one of the two
// forms of the ruling, and the note decodes as a `ChangeNote`. Two outputs
// with other trees and URLs give other notes. A failed and a timed-out run
// give the note that says the checks did not pass, also when the file has
// `RESULT completed success` after a carriage return, and a line that would
// be a second `RESULT` line but for a byte that is not UTF-8. A note of
// more than 500 characters is refused before anything writes.
// Counterexamples: a fixed note; "passed" because the word `success` is
// somewhere else in the file.
import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { ChangeNote } from "../../src/domain/change-events.ts"
import {
  answers,
  checkRun,
  checkTree,
  current,
  evidenceRun,
  failedNote,
  fileOf,
  goodEvidence,
  option,
  other,
  passedNote,
  result,
  runLine,
  statusJson,
  waive,
  withByte,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** A second run's URL. */
const otherUrl = "https://github.com/Ethan826/tarlatan/actions/runs/7"

/** `record` over the output `check` about a session on `tree`. */
const recorded = (
  scratch: Scratch,
  check: string | Uint8Array,
  tree: string = current,
) =>
  evidenceRun(scratch, "record", {
    evidence: goodEvidence,
    outputs: { "check.out": check },
    tl: {
      ...answers(false),
      status: { stdout: statusJson(option(tree, true)) },
      check: { tree },
    },
  })

/** The one write of `record`, and its exit status. */
const onlyWrite = (run: ReturnType<typeof recorded>) => {
  expect(run.run.stderr).toBe("")
  expect(run.run.status).toBe(0)
  expect(run.writes).toHaveLength(1)
  return run.writes[0] ?? []
}

/** A passing run of each of two trees gives each its own note. */
const passedChecked = (scratch: Scratch) => {
  const first = onlyWrite(recorded(scratch, checkRun(current, "success")))
  expect(first).toEqual(waive(passedNote(current)))
  const output = fileOf([
    checkTree(other),
    runLine(otherUrl),
    result("success"),
  ])
  const second = recorded(scratch, output, other).writes[1] ?? []
  expect(second).toEqual(waive(passedNote(other, otherUrl)))
  expect(second).not.toEqual(first)
  expect(Schema.is(ChangeNote)(first[3])).toBe(true)
}

/** A failed run with a misleading line and a byte that is not UTF-8. */
const failedOutput = withByte(
  fileOf([
    checkTree(current),
    runLine(),
    "log: step 3\rRESULT completed success",
    "RESU~LT completed success",
    result("failure"),
  ]),
)

/** A failed run gives the note that says the checks did not pass. */
const failedChecked = (scratch: Scratch) => {
  const write = onlyWrite(recorded(scratch, failedOutput))
  expect(write).toEqual(waive(failedNote(current, result("failure"))))
  expect(Schema.is(ChangeNote)(write[3])).toBe(true)
}

/** A run that timed out gives the note that says so. */
const timedOutChecked = (scratch: Scratch) => {
  const write = onlyWrite(recorded(scratch, checkRun(current, "timed_out")))
  expect(write).toEqual(waive(failedNote(current, result("timed_out"))))
}

/** A URL that makes the note longer than 500 characters. */
const longUrl = `https://github.com/Ethan826/tarlatan/actions/runs/${"1".repeat(
  460,
)}`

/** A note of more than 500 characters is refused before the write. */
const longChecked = (scratch: Scratch) => {
  const output = fileOf([
    checkTree(current),
    runLine(longUrl),
    result("success"),
  ])
  const run = recorded(scratch, output)
  expect(run.run.status).toBe(1)
  expect(run.run.stderr).toContain("more than 500")
  expect(run.writes).toEqual([])
}

describe("evidence.py record writes the run's own note (fact 1)", () => {
  it.effect(
    "a passing run of each tree gives its own note",
    () => withScratch(passedChecked),
    scriptMillis,
  )
  it.effect(
    "a failed run says that the checks did not pass",
    () => withScratch(failedChecked),
    scriptMillis,
  )
  it.effect(
    "a run that timed out says that the checks did not pass",
    () => withScratch(timedOutChecked),
    scriptMillis,
  )
  it.effect(
    "a note of more than 500 characters is refused before the write",
    () => withScratch(longChecked),
    scriptMillis,
  )
})
