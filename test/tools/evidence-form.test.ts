// evidence.py checks the form of the whole evidence file first (dogfood-58
// ruling 7, fact 8). Each command refuses, exits 1 and asks `tl` nothing
// for a wrong type, a missing, unknown or repeated key at either level, an
// empty or repeated name, empty `lines`, an empty string in `lines`, a
// line with a line feed, a path that is empty or has a NUL, a string that
// cannot be written as UTF-8, and a file that is not JSON. When the
// command that writes exits 7, the script exits 7; when `status` or `next`
// exits 7, the script exits 1 and has written nothing. Counterexamples: an
// invalid entry skipped with no error; every failure turned into 1.
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  closeCall,
  entry,
  evidenceRun,
  goodEvidence,
  goodOutputs,
  killed,
  reviewCall,
  waive,
  passedNote,
  current,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** The good entry, and the good evidence with its entries replaced. */
const good = entry("m1", "m1.out", [killed])
const withEntries = (...required: ReadonlyArray<unknown>) => ({
  check: "check.out",
  required,
})

/** The raw text of evidence with one entry, whose members are `members`. */
const rawEntry = (members: string) =>
  `{"check": "c", "required": [{${members}}]}`

/** One evidence file that is refused, as JSON or as raw text. */
interface Malformed {
  readonly name: string
  readonly evidence?: unknown
  readonly raw?: string
}

const malformed: ReadonlyArray<Malformed> = [
  { name: "a list at the top", evidence: [goodEvidence] },
  { name: "a number for check", evidence: { ...goodEvidence, check: 5 } },
  {
    name: "an object for required",
    evidence: { ...goodEvidence, required: {} },
  },
  {
    name: "a string for lines",
    evidence: withEntries({ ...good, lines: "x" }),
  },
  { name: "a number for a name", evidence: withEntries({ ...good, name: 3 }) },
  { name: "a missing key at the top", evidence: { check: "check.out" } },
  {
    name: "a missing key in an entry",
    evidence: withEntries({ name: "m1", output: "m1.out" }),
  },
  {
    name: "an unknown key at the top",
    evidence: { ...goodEvidence, note: "" },
  },
  {
    name: "an unknown key in an entry",
    evidence: withEntries({ ...good, tests: [] }),
  },
  {
    name: "a repeated key at the top",
    raw: '{"check": "check.out", "check": "a", "required": []}',
  },
  {
    name: "a repeated key in an entry",
    raw: rawEntry('"name": "m1", "name": "m2", "output": "o", "lines": ["x"]'),
  },
  { name: "an empty name", evidence: withEntries({ ...good, name: "" }) },
  { name: "a repeated name", evidence: withEntries(good, good) },
  { name: "empty lines", evidence: withEntries({ ...good, lines: [] }) },
  { name: "an empty line", evidence: withEntries({ ...good, lines: [""] }) },
  {
    name: "a line with a line feed",
    evidence: withEntries({ ...good, lines: ["a\nb"] }),
  },
  { name: "an empty path", evidence: { ...goodEvidence, check: "" } },
  {
    name: "a path with a NUL",
    evidence: { ...goodEvidence, check: "a\u0000" },
  },
  {
    name: "a name that cannot be written as UTF-8",
    raw: rawEntry('"name": "\\ud800", "output": "o", "lines": ["x"]'),
  },
  { name: "a file that is not JSON", raw: "check = check.out" },
]

/** Checks that `command` refuses one malformed file before asking `tl`. */
const refusalChecked =
  (command: string, each: Malformed) => (scratch: Scratch) => {
    const { run, calls } = evidenceRun(scratch, command, {
      evidence: each.evidence,
      ...(each.raw === undefined ? {} : { rawEvidence: each.raw }),
      outputs: goodOutputs,
      tl: answers(true),
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain("evidence.py refused: evidence:")
    expect(calls).toEqual([])
  }

/** The command that writes for each command, and its call. */
const writers = [
  { command: "record", key: "check", call: waive(passedNote(current)) },
  { command: "review", key: "review", call: reviewCall },
  { command: "close", key: "session", call: closeCall },
]

/** Checks that the status of the command that writes is passed on. */
const statusChecked =
  (each: (typeof writers)[number]) => (scratch: Scratch) => {
    const { run, writes } = evidenceRun(scratch, each.command, {
      evidence: goodEvidence,
      outputs: goodOutputs,
      tl: { ...answers(true), [each.key]: { exit: 7 } },
    })
    expect(run.status).toBe(7)
    expect(writes).toEqual([each.call])
  }

/** Checks that a failed read of `tl` exits 1 and writes nothing. */
const readChecked = (command: string, key: string) => (scratch: Scratch) => {
  const { run, writes } = evidenceRun(scratch, command, {
    evidence: goodEvidence,
    outputs: goodOutputs,
    tl: { ...answers(true), [key]: { exit: 7 } },
  })
  expect(run.status).toBe(1)
  expect(writes).toEqual([])
}

describe("evidence.py checks the evidence file's form (fact 8)", () => {
  for (const command of ["record", "review", "close"])
    for (const each of malformed)
      it.effect(
        `${command}: ${each.name}`,
        () => withScratch(refusalChecked(command, each)),
        scriptMillis,
      )
})

describe("evidence.py passes on the status of what writes (fact 8)", () => {
  for (const each of writers)
    it.effect(
      `${each.command} exits 7 when its command exits 7`,
      () => withScratch(statusChecked(each)),
      scriptMillis,
    )
  for (const [command, key] of [
    ["record", "status"],
    ["review", "next"],
  ] as const)
    it.effect(
      `${command} exits 1 when ${key} exits 7`,
      () => withScratch(readChecked(command, key)),
      scriptMillis,
    )
})
