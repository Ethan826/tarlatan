// `tools/coordinator/ci_mutants.py` refuses a bad list of mutants before it
// pushes (dogfood-57 rulings 6 and 7, fact 10): started from the command
// line with stand-ins for `git` and `gh` first on PATH (stand-ins.ts), it
// exits nonzero, with `checked`'s own refusal and no `git push` among the
// recorded calls, for a mutant that applies zero times or twice, one that
// changes nothing, an empty list, a repeated name, the name "control", a
// test file the tree lacks, a wrong key and an empty list of tests. The
// stand-in for `git` answers the calls before the check, so each case
// reaches it. A valid list reaches `git push`, and the run it reports
// succeeds. Counterexamples: a refusal that comes after the push; a script
// that refuses everything.
import { describe, expect, it } from "@effect/vitest"
import {
  commandsIn,
  runScript,
  type Scratch,
  scriptMillis,
  withScratch,
  writeJson,
} from "./stand-ins.ts"

/** The tree under test, as `git` would name it. */
const tree = "a".repeat(40)

/** The tree's files, by path. */
const files: Readonly<Record<string, string>> = {
  "src/a.ts": "export const a = 1\nexport const b = 1\n",
  "test/a.test.ts": "it('reads a', () => {})\n",
}

/** A valid mutant. */
const valid = {
  name: "m1",
  file: "src/a.ts",
  find: "a = 1",
  replace: "a = 9",
  tests: ["test/a.test.ts"],
}

/** The script over `mutants`: its run, and the `git` commands it ran. */
const scriptOver = (scratch: Scratch, mutants: unknown) => {
  writeJson(`${scratch.state}/tree.json`, files)
  writeJson(`${scratch.dir}/mutants.json`, mutants)
  const run = runScript(
    scratch,
    "ci_mutants.py",
    [tree, "t1", `${scratch.dir}/mutants.json`],
    {},
  )
  return { run, commands: commandsIn(`${scratch.state}/git-calls.jsonl`) }
}

/** The check's refusal of empty, repeated or reserved names. */
const names = "mutants: empty, repeated or reserved name"

/** One refused list and the words of its refusal. */
interface RefusedCase {
  readonly name: string
  readonly mutants: unknown
  readonly says: string
}

const refused: ReadonlyArray<RefusedCase> = [
  {
    name: "a mutant that applies zero times",
    mutants: [{ ...valid, find: "a = 7" }],
    says: "m1: applies 0 times, or changes nothing",
  },
  {
    name: "a mutant that applies twice",
    mutants: [{ ...valid, find: "= 1" }],
    says: "m1: applies 2 times, or changes nothing",
  },
  {
    name: "a mutant that changes nothing",
    mutants: [{ ...valid, replace: valid.find }],
    says: "m1: applies 1 times, or changes nothing",
  },
  { name: "an empty list", mutants: [], says: names },
  { name: "a repeated name", mutants: [valid, valid], says: names },
  {
    name: "the name control",
    mutants: [{ ...valid, name: "control" }],
    says: names,
  },
  {
    name: "a test file the tree lacks",
    mutants: [{ ...valid, tests: ["test/gone.test.ts"] }],
    says: "cat-file",
  },
  {
    name: "a wrong key",
    mutants: [{ ...valid, note: "an extra key" }],
    says: "m1: wrong keys or no tests",
  },
  {
    name: "an empty list of tests",
    mutants: [{ ...valid, tests: [] }],
    says: "m1: wrong keys or no tests",
  },
]

/** Checks one refused list in `scratch`. */
const refusalChecked = (each: RefusedCase) => (scratch: Scratch) => {
  const { run, commands } = scriptOver(scratch, each.mutants)
  expect(run.status).not.toBe(0)
  expect(run.stderr).toContain(each.says)
  expect(commands[0]).toBe("cat-file")
  expect(commands).not.toContain("push")
}

/** Checks that a valid list is pushed and its run's success reported. */
const pushChecked = (scratch: Scratch) => {
  const { run, commands } = scriptOver(scratch, [valid])
  expect(run.stderr).toBe("")
  expect(run.status).toBe(0)
  expect(commands.filter(isPush)).toHaveLength(2)
  expect(run.stdout).toContain("RESULT completed success")
}

/** Whether a command is `git push`. */
const isPush = (command: string): boolean => command === "push"

describe("ci_mutants.py refuses a bad list before it pushes (fact 10)", () => {
  for (const each of refused)
    it.effect(each.name, () => withScratch(refusalChecked(each)), scriptMillis)

  it.effect(
    "pushes a valid list, and exits 0 on the run's success",
    () => withScratch(pushChecked),
    scriptMillis,
  )
})
