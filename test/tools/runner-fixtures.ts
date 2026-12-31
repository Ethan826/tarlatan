// The made-up subject, mutants and Vitest reports that the tests of
// `tools/coordinator/runner.py` share (dogfood-57 facts 8 and 9), and how
// they run it: over the subject, a list of mutants, and the answers of the
// stand-in `bun` (stand-ins.ts), the control's first, each file of the
// subject watched, so the stand-in records its bytes at every run.
import { mkdirSync, writeFileSync } from "node:fs"
import { runScript, type Scratch, writeJson } from "./stand-ins.ts"

/** The subject's files, the second with CRLF line ends. */
export const sources: Readonly<Record<string, string>> = {
  "src/a.ts": "export const a = 1\nexport const b = 2\n",
  "src/crlf.ts": "export const c = 1\r\nexport const d = 2\r\n",
}

/** A mutant as mutants.json lists it. */
export interface Mutant {
  readonly name: string
  readonly file: string
  readonly find: string
  readonly replace: string
  readonly tests: ReadonlyArray<string>
}

/** One test case of a report, as Vitest's JSON reporter writes it. */
export interface Case {
  readonly status: string
  readonly failureMessages: ReadonlyArray<string>
}

/** One test file of a report, with its cases. */
interface FileReport {
  readonly file: string
  readonly cases: ReadonlyArray<Case>
}

/** The stand-in's answer to one run: its report or none, and its end. */
export interface Answer {
  readonly report: ReadonlyArray<FileReport> | null
  readonly exit: number
  readonly crash?: boolean
}

/** A test that passed, and one that was skipped. */
export const passed: Case = { status: "passed", failureMessages: [] }
export const skipped: Case = { status: "skipped", failureMessages: [] }

/** A test whose assertion failed. */
export const assertion: Case = {
  status: "failed",
  failureMessages: ["AssertionError: expected 1 to be 2 // Object.is equality"],
}

/** A test that failed with an error other than an assertion's. */
export const typeError: Case = {
  status: "failed",
  failureMessages: ["TypeError: boom"],
}

/** The test files of `src/a.ts` and of `src/crlf.ts`. */
export const aTest = "test/a.test.ts"
export const cTest = "test/c.test.ts"

/** Each of `tests` with `cases`, the run exiting with `exit`. */
export const ran = (
  tests: ReadonlyArray<string>,
  cases: ReadonlyArray<Case>,
  exit: number,
): Answer => ({ report: tests.map((file) => ({ file, cases })), exit })

/** A fault in `src/a.ts`, tested by `test/a.test.ts`. */
export const m1: Mutant = {
  name: "m1",
  file: "src/a.ts",
  find: "a = 1",
  replace: "a = 9",
  tests: [aTest],
}

/** The subject's directory in `scratch`. */
export const subjectIn = (scratch: Scratch): string => `${scratch.dir}/subject`

/** Writes the subject's files under `subject`. */
const subjectWritten = (subject: string) => {
  mkdirSync(`${subject}/src`, { recursive: true })
  for (const [path, text] of Object.entries(sources))
    writeFileSync(`${subject}/${path}`, text)
}

/**
 * The runner over the subject, `mutants` and the stand-in's `answers`, the
 * control's first: its run and its report lines.
 */
export const runnerOver = (
  scratch: Scratch,
  mutants: ReadonlyArray<Mutant>,
  answers: ReadonlyArray<Answer>,
) => {
  const subject = subjectIn(scratch)
  subjectWritten(subject)
  mkdirSync(`${scratch.dir}/runner-temp`)
  writeJson(`${scratch.dir}/mutants.json`, mutants)
  writeJson(`${scratch.state}/answers.json`, answers)
  const run = runScript(
    scratch,
    "runner.py",
    [subject, `${scratch.dir}/mutants.json`],
    {
      RUNNER_TEMP: `${scratch.dir}/runner-temp`,
      STAND_IN_WATCH: JSON.stringify(Object.keys(sources)),
    },
  )
  return { run, lines: run.stdout.split("\n").filter(isReportLine) }
}

/** Whether a line of the runner's output is a report line. */
const isReportLine = (line: string): boolean => line.startsWith("MUTANT")
