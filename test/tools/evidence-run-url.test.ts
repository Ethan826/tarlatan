// `evidence.py record` refuses a run's URL whose repository is `.` or `..`
// (dogfood-58 ruling 7, fact 2; review myce92rh F2): such a URL loses the
// owner or the repository once it is normalized. A repository with dots
// elsewhere, such as `.github` or `a.b`, stays valid, and its URL is in the
// note. Counterexample: any run of the characters `A-Za-z0-9._-` taken for
// a repository.
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  checkTree,
  current,
  evidenceRun,
  fileOf,
  goodEvidence,
  passedNote,
  result,
  runLine,
  waive,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** A run's URL in `repository` of the owner named "owner". */
const urlIn = (repository: string) =>
  `https://github.com/owner/${repository}/actions/runs/123`

/** `record` over a passing output whose run is in `repository`. */
const recorded = (scratch: Scratch, repository: string) =>
  evidenceRun(scratch, "record", {
    evidence: goodEvidence,
    outputs: {
      "check.out": fileOf([
        checkTree(current),
        runLine(urlIn(repository)),
        result("success"),
      ]),
    },
    tl: answers(false),
  })

/** `.` or `..` as the repository is refused before anything writes. */
const dotsChecked = (repository: string) => (scratch: Scratch) => {
  const { run, writes } = recorded(scratch, repository)
  expect(run.status).toBe(1)
  expect(run.stderr).toContain("evidence.py refused: check: the line")
  expect(run.stderr).toContain("wrong form")
  expect(writes).toEqual([])
}

/** A repository with dots elsewhere is recorded with its URL. */
const dottedChecked = (repository: string) => (scratch: Scratch) => {
  const { run, writes } = recorded(scratch, repository)
  expect(run.stderr).toBe("")
  expect(run.status).toBe(0)
  expect(writes).toEqual([waive(passedNote(current, urlIn(repository)))])
}

describe("evidence.py refuses . and .. as the repository (review F2)", () => {
  for (const repository of [".", ".."])
    it.effect(
      `refuses the repository ${repository}`,
      () => withScratch(dotsChecked(repository)),
      scriptMillis,
    )
  for (const repository of [".github", "a.b", "..a"])
    it.effect(
      `records the repository ${repository}`,
      () => withScratch(dottedChecked(repository)),
      scriptMillis,
    )
})
