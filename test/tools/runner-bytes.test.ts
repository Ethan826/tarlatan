// `tools/coordinator/runner.py` puts each file back byte for byte
// (dogfood-57 rulings 6 and 7, fact 9), started with python3 over a
// made-up subject, a stand-in `bun` first on PATH recording the bytes of
// every file of the subject at each run (runner-fixtures.ts). While each
// run's tests run, the subject differs from the original only by that
// mutant's fault, and after each mutant and at the end every file is back:
// after tests that failed, after a crash of `bun`, after the last mutant,
// and in a file with CRLF line ends whose fault spans a line end.
// Counterexamples: two faults planted at once; the last file left changed;
// line ends changed during the run and put back after it.
import { describe, expect, it } from "@effect/vitest"
import {
  type Answer,
  aTest,
  assertion,
  cTest,
  m1,
  type Mutant,
  passed,
  ran,
  runnerOver,
  sources,
  subjectIn,
  typeError,
} from "./runner-fixtures.ts"
import {
  fileHex,
  filesSeen,
  hexOf,
  type Scratch,
  scriptMillis,
  withScratch,
} from "./stand-ins.ts"

/** The fault across a CRLF line end, in the file with CRLF line ends. */
const m2: Mutant = {
  name: "m2",
  file: "src/crlf.ts",
  find: "c = 1\r\nexport const d",
  replace: "c = 7\r\nexport const d",
  tests: [cTest],
}

/** A second fault in `src/a.ts`, the last mutant. */
const m3: Mutant = { ...m1, name: "m3", find: "b = 2", replace: "b = 8" }

/** A source with `mutant` planted when it is the mutant's file. */
const plantedIn = (path: string, text: string, mutant?: Mutant) =>
  mutant?.file === path ? text.replace(mutant.find, mutant.replace) : text

/** The subject's files, by path, as hexadecimal, with `mutant` planted. */
const filesWith = (mutant?: Mutant): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(sources).map(([path, text]) => [
      path,
      hexOf(plantedIn(path, text, mutant)),
    ]),
  )

/** The subject's files as they are now, by path, as hexadecimal. */
const filesNow = (subject: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.keys(sources).map((path) => [path, fileHex(`${subject}/${path}`)]),
  )

/** Runs three mutants: failed tests, a crash of `bun`, and a last one. */
const bytesChecked = (scratch: Scratch) => {
  const answers: ReadonlyArray<Answer> = [
    ran([aTest, cTest], [passed], 0),
    ran([aTest], [assertion], 1),
    { report: null, exit: 0, crash: true },
    ran([aTest], [typeError], 1),
  ]
  const { lines } = runnerOver(scratch, [m1, m2, m3], answers)
  expect(lines).toHaveLength(5)
  expect(filesSeen(scratch.state)).toEqual([
    filesWith(),
    filesWith(m1),
    filesWith(m2),
    filesWith(m3),
  ])
  expect(filesNow(subjectIn(scratch))).toEqual(filesWith())
}

describe("runner.py puts each file back byte for byte (fact 9)", () => {
  it.effect(
    "plants one fault at a time, through failures, a crash and CRLF",
    () => withScratch(bytesChecked),
    scriptMillis,
  )
})
