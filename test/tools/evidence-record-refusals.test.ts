// `evidence.py record` refuses an output that is not usable (dogfood-58
// ruling 7, fact 2): with no `tree`, `run` or `RESULT` line, two of one of
// them, a malformed URL, another tree, a missing file, the output of a
// successful ci_mutants.py, `RESULT NO RUN`, `RESULT in_progress`, and a
// `tree` line with the right id and workflow but other words between them.
// Each refusal exits 1 and has written nothing. It accepts both names of
// the workflow. When `check waive` exits 0 and prints another tree, or no
// tree that can be read (also when its key `tree` is given twice), `record`
// exits 1 and says so after the stand-in has recorded the write; when `tl`
// refuses with `AlreadyWaived`, `record` passes on the message and the
// status. Counterexamples: the first
// matching line taken and the second ignored; a mutant run recorded as the
// full checks.
import { describe, expect, it } from "@effect/vitest"
import {
  answers,
  checkRun,
  checkTree,
  current,
  evidenceRun,
  fileOf,
  goodEvidence,
  mutantRun,
  other,
  passedNote,
  result,
  runLine,
  waive,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** The lines of a passing output of ci-check.sh. */
const tree = checkTree(current)
const run = runLine()
const passed = result("success")

/** One refused output and the words of its refusal. */
interface Refusal {
  readonly name: string
  readonly output: string | undefined
  readonly says: string
}

const refusals: ReadonlyArray<Refusal> = [
  { name: "no tree line", output: fileOf([run, passed]), says: "0 lines" },
  { name: "no run line", output: fileOf([tree, passed]), says: "0 lines" },
  { name: "no RESULT line", output: fileOf([tree, run]), says: "0 lines" },
  {
    name: "two tree lines",
    output: fileOf([tree, run, passed, checkTree(other)]),
    says: "2 lines",
  },
  {
    name: "two run lines",
    output: fileOf([
      tree,
      run,
      runLine("https://github.com/Ethan826/tarlatan/actions/runs/8"),
      passed,
    ]),
    says: "2 lines",
  },
  {
    name: "two RESULT lines, the first failed",
    output: fileOf([tree, run, result("failure"), passed]),
    says: "2 lines",
  },
  {
    name: "a malformed URL",
    output: fileOf([
      tree,
      runLine("https://github.com/Ethan826/tarlatan/actions/runs/12a"),
      passed,
    ]),
    says: "wrong form",
  },
  {
    name: "another tree",
    output: checkRun(other, "success"),
    says: "not the current",
  },
  { name: "a missing file", output: undefined, says: "cannot be read" },
  {
    name: "a successful run of ci_mutants.py",
    output: mutantRun(current),
    says: "wrong form",
  },
  {
    name: "RESULT NO RUN",
    output: fileOf([tree, run, "RESULT NO RUN"]),
    says: "wrong form",
  },
  {
    name: "RESULT in_progress",
    output: fileOf([tree, run, "RESULT in_progress "]),
    says: "wrong form",
  },
  {
    name: "other words between the tree and the workflow",
    output: fileOf([tree.replace(" workflow", " extra workflow"), run, passed]),
    says: "wrong form",
  },
]

/** `record` over `output`, none for a missing file, with `tl`'s answers. */
const recorded = (
  scratch: Scratch,
  output: string | undefined,
  tl = answers(false),
) =>
  evidenceRun(scratch, "record", {
    evidence: goodEvidence,
    outputs: output === undefined ? {} : { "check.out": output },
    tl,
  })

/** Checks one refused output. */
const refusalChecked = (each: Refusal) => (scratch: Scratch) => {
  const { run: ran, writes } = recorded(scratch, each.output)
  expect(ran.status).toBe(1)
  expect(ran.stderr).toContain(each.says)
  expect(writes).toEqual([])
}

/** Both names of the workflow are accepted. */
const workflowsChecked = (scratch: Scratch) => {
  for (const workflow of ["check.yml", "check-parallel.yml"]) {
    const output = fileOf([checkTree(current, workflow), run, passed])
    expect(recorded(scratch, output).run.status).toBe(0)
  }
  const note = waive(passedNote(current))
  expect(recorded(scratch, checkRun(current, "success")).writes).toEqual([
    note,
    note,
    note,
  ])
}

/**
 * What `check waive` prints with its key `tree` given twice, both times the
 * current tree: a reader that keeps one of them would take it for the tree.
 */
const repeatedTree = `{"opId":"op-1","tree":"${current}","tree":"${current}"}`

/**
 * A waiver of another tree, of no tree that can be read, one whose `tree`
 * is given twice (review mycc2osp F1), and two whose `tree` is not a tree's
 * id (review mycg33ca F3): each exits 1 after the write.
 */
const wrongTreeChecked = (scratch: Scratch) => {
  const good = checkRun(current, "success")
  const checks = [
    { check: { tree: other }, says: "wrong" },
    { check: { stdout: "waived" }, says: "unknown" },
    { check: { stdout: repeatedTree }, says: "unknown" },
    { check: { stdout: '{"tree":123}' }, says: "unknown" },
    { check: { stdout: '{"tree":"waived"}' }, says: "unknown" },
  ]
  for (const { check, says } of checks) {
    const ran = recorded(scratch, good, { ...answers(false), check })
    expect(ran.run.status).toBe(1)
    expect(ran.run.stderr).toContain("the waiver is in the log")
    expect(ran.run.stderr).toContain(`its tree is ${says}`)
  }
  const writes = recorded(scratch, good, answers(false)).writes
  expect(writes).toHaveLength(checks.length + 1)
}

/** `tl`'s own refusal, passed on. */
const alreadyChecked = (scratch: Scratch) => {
  const refused = {
    stderr: "tl: refused: AlreadyWaived\n",
    exit: 1,
  }
  const ran = recorded(scratch, checkRun(current, "success"), {
    ...answers(false),
    check: refused,
  })
  expect(ran.run.status).toBe(1)
  expect(ran.run.stderr).toBe(refused.stderr)
  expect(ran.writes).toEqual([waive(passedNote(current))])
}

describe("evidence.py record refuses unusable outputs (fact 2)", () => {
  for (const each of refusals)
    it.effect(each.name, () => withScratch(refusalChecked(each)), scriptMillis)

  it.effect(
    "accepts both names of the workflow",
    () => withScratch(workflowsChecked),
    scriptMillis,
  )
  it.effect(
    "exits 1 after a waiver of another tree or of no readable tree",
    () => withScratch(wrongTreeChecked),
    scriptMillis,
  )
  it.effect(
    "passes on tl's refusal AlreadyWaived and its status",
    () => withScratch(alreadyChecked),
    scriptMillis,
  )
})
