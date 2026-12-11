// Dogfood-32 ruling 2: in the implement and correct briefs, Claude's and
// Codex's, a test command with an `example` gets, after its call,
// `` e.g. `<launcher> <name> <example>` ``; a command without one keeps
// v0.3.2's line byte for byte. The run rules of both clients gain one
// rule, that `tl-test`'s REFUSED result is about the arguments, not a
// denial, which each brief holds exactly once. Counterexamples: the
// example shown for the wrong command; the old line changed.
//
// New behavior, no base stub (the example is a field of the brief's
// command, which the base ignores): the example lines fail at their
// `toContain`, and the rule's count is 0 there. The old-line cases are
// regression guards and pass at the base.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { Revision } from "../../src/domain/ids.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import type { TestBrief } from "../../src/format/test-brief.ts"

const launcher = "/Users/o/state/tl-test.sh"

/** The Go command, with an example matching its second pattern. */
const goCommand = {
  name: "go",
  command: ["go", "test"] as const,
  files: ["internal/**/*_test.go", "app/**/*_test.go"],
  env: {},
  timeLimitSeconds: 300,
  maxFiles: 10,
  passAs: TestArgumentForms.Files,
  example: "app/services/identity/ssn/ssn_test.go",
}

/** A command without an example, listed after the Go command. */
const unitCommand = {
  name: "unit",
  command: ["bun", "test"] as const,
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 120,
  maxFiles: 50,
  passAs: TestArgumentForms.Files,
}

const tests: TestBrief = { launcher, commands: [goCommand, unitCommand] }

/** The Go command's line, its example after the call. */
const goLine =
  "- `go`: files matching `internal/**/*_test.go`, `app/**/*_test.go`; " +
  "time limit 300 s; at most 10 files per run (maxFiles 10). " +
  `Call: \`${launcher} go <file>...\`; ` +
  `e.g. \`${launcher} go app/services/identity/ssn/ssn_test.go\``

/** The unit command's line, as v0.3.2 wrote it. */
const unitLine =
  "- `unit`: files matching `test/**/*.test.ts`; time limit 120 s; " +
  "at most 50 files per run (maxFiles 50). " +
  `Call: \`${launcher} unit <file>...\``

/** The new run rule (ruling 2). */
const refusedRule =
  "tl-test's REFUSED result is about your arguments, not a denial: read " +
  "its reason, fix the arguments and run again; the rule to quote a " +
  "refusal and stop applies to the sandbox, not to it."

const implementInput = {
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: [],
  tests,
}

const correctInput = {
  ...implementInput,
  findingsFile: "F1.\n",
  priorHandoff: "Done.",
  tree: Revision.make("a".repeat(40)),
}

/** The four briefs: implement and correct, for Claude and for Codex. */
const briefs = [
  ["Claude implement", implementBrief(implementInput)],
  ["Claude correct", correctBrief(correctInput)],
  [
    "Codex implement",
    implementBrief({ ...implementInput, client: Clients.Codex }),
  ],
  ["Codex correct", correctBrief({ ...correctInput, client: Clients.Codex })],
] as const

/** The lines of `text`. */
const linesOf = (text: string) => text.split("\n")

/** How many times `part` occurs in `text`. */
const occurrences = (text: string, part: string) => text.split(part).length - 1

describe("a test command's example in the briefs (dogfood-32 ruling 2)", () => {
  it.each(briefs)("%s shows the example after its call", (_, text) => {
    expect(linesOf(text)).toContain(goLine)
  })

  it.each(briefs)(
    "%s keeps v0.3.2's line for a command without one",
    (_, text) => {
      expect(linesOf(text)).toContain(unitLine)
      expect(occurrences(text, "e.g.")).toBe(1)
    },
  )

  it.each(briefs)("%s holds the REFUSED rule exactly once", (_, text) => {
    expect(occurrences(text, refusedRule)).toBe(1)
    expect(linesOf(text)).toContain(refusedRule)
  })

  it("shows each example beside its own command only", () => {
    const swapped: TestBrief = {
      launcher,
      commands: [
        unitCommand,
        { ...goCommand, example: "internal/a/a_test.go" },
      ],
    }
    const text = implementBrief({ ...implementInput, tests: swapped })
    const lines = linesOf(text)
    expect(lines).toContain(unitLine)
    expect(lines).toContain(
      goLine.replace(
        "app/services/identity/ssn/ssn_test.go",
        "internal/a/a_test.go",
      ),
    )
    expect(lines.findIndex((line) => line.startsWith("- `unit`"))).toBe(
      lines.indexOf(unitLine),
    )
  })
})
