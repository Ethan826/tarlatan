// What the briefs say about test commands (dogfood-11 ruling 10; design
// "Briefs and the handoff", D2, A7, A13): each fact in the implement and
// correct briefs with test commands, the review brief's sentence, and the
// briefs without them left byte for byte as they were. Since dogfood-18
// the test paragraphs end "What to do", before the "Denials" section, and
// the review brief's sentence stays after the handoff, before the stop
// rule.
import { describe, expect, it } from "@effect/vitest"
import { Revision } from "../../src/domain/ids.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
  snapshotCoverage,
} from "../../src/format/brief.ts"
import {
  type TestBrief,
  testClaimsUnverified,
  testRunsHeading,
} from "../../src/format/test-brief.ts"

const tree = Revision.make("a".repeat(40))
const base = Revision.make("b".repeat(40))
const launcher = "/Users/o/state/tl-test.sh"

const tests: TestBrief = {
  launcher,
  commands: [
    {
      name: "unit",
      command: ["bun", "--bun", "vitest", "run"],
      files: ["test/**/*.test.ts", "lint-fixtures/**/*.test.ts"],
      env: {},
      timeLimitSeconds: 120,
      maxFiles: 50,
      passAs: TestArgumentForms.Files,
    },
    {
      name: "script",
      command: ["node"],
      files: ["test/*.test.mjs"],
      env: {},
      timeLimitSeconds: 60,
      maxFiles: 1,
      passAs: TestArgumentForms.Files,
    },
  ],
}

const implementInput = {
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: ["bun run verify"],
}
const correctInput = {
  ...implementInput,
  findingsFile: "F1.\n",
  priorHandoff: "Done.",
  tree,
}

/** Every fact ruling 10 requires in the implement and correct briefs. */
const requiredFacts = [
  "`unit`: files matching `test/**/*.test.ts`, `lint-fixtures/**/*.test.ts`; " +
    "time limit 120 s; at most 50 files per run (maxFiles 50).",
  `Call: \`${launcher} unit <file>...\``,
  "`script`: files matching `test/*.test.mjs`; time limit 60 s; at most 1 " +
    "files per run (maxFiles 1).",
  `Call: \`${launcher} script <file>...\``,
  "A run is your own feedback, not a gate, and tl-test's argument check is " +
    "not a security boundary.",
  "Read the result line tl-test prints last, not which files ran",
  "Give the Bash tool its maximum timeout, 600000 ms.",
  "(maxFiles 1) takes one file.",
  "Never start a background service from a test.",
  "On macOS, mktemp -d without a template ignores TMPDIR.",
  `under the heading "${testRunsHeading}".`,
  "Test runs (the agent's report, unverified by tarlatan)",
]

describe("the briefs with test commands (dogfood-11 ruling 10)", () => {
  it.each([
    ["implement", implementBrief({ ...implementInput, tests })],
    ["correct", correctBrief({ ...correctInput, tests })],
  ])("%s carries every fact, after the check commands line", (_name, text) => {
    requiredFacts.forEach((fact) => {
      expect(text).toContain(fact)
    })
    expect(text.indexOf("You may run these check commands")).toBeLessThan(
      text.indexOf("You may run these test commands"),
    )
  })

  it.each([
    [
      "implement",
      implementBrief(implementInput),
      implementBrief({ ...implementInput, tests }),
    ],
    [
      "correct",
      correctBrief(correctInput),
      correctBrief({ ...correctInput, tests }),
    ],
  ])(
    "%s without test commands is the brief with them less the test paragraphs",
    (_name, without, withTests) => {
      expect(without).not.toContain("tl-test")
      // "Searching" follows "What to do" since dogfood-25, before Denials.
      const denials = "\n\n## Searching\n"
      const before = without.slice(0, without.indexOf(denials))
      const after = without.slice(without.indexOf(denials))
      expect(without.indexOf(denials)).toBeGreaterThan(0)
      expect(withTests.startsWith(before)).toBe(true)
      expect(withTests.endsWith(after)).toBe(true)
      expect(withTests.indexOf("You may run these test commands")).toBeLessThan(
        withTests.indexOf(denials),
      )
    },
  )

  it(
    "the review brief carries the unverified-claims sentence only when " +
      "asked",
    () => {
      const input = {
        task: "T.\n",
        rulings: [],
        tree,
        baseRevision: base,
        changedPaths: [],
        lastHandoff: "Ran the tests: all PASSED.",
        coverage: snapshotCoverage,
      }
      const plain = reviewBrief(input)
      expect(reviewBrief({ ...input, testClaims: false })).toBe(plain)
      expect(plain).not.toContain(testClaimsUnverified)
      const claimed = reviewBrief({ ...input, testClaims: true })
      expect(claimed).toContain(
        `Ran the tests: all PASSED.\n\n${testClaimsUnverified}\n\n## If ` +
          `something is denied\n`,
      )
      expect(claimed.indexOf(testClaimsUnverified)).toBeLessThan(
        claimed.indexOf("## Your reply"),
      )
      expect(claimed.replace(`\n\n${testClaimsUnverified}`, "")).toBe(plain)
    },
  )
})
