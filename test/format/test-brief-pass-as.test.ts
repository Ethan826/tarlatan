// Dogfood-36 ruling 6: in the implement and correct briefs, Claude's and
// Codex's, a package-form command's line says, after its call and its
// example, that `tl-test` runs the package of each named file; a
// files-form command's line is 0.3.5's. A brief whose commands are all in
// the files form equals, byte for byte, the brief without test commands
// with 0.3.5's test paragraphs inserted where "What to do" ends and, in
// Codex's, the Denials a launch with test commands keeps (dogfood-43b
// rulings 1 and 2); the
// paragraphs, in test-brief-035.ts, were copied from v0.3.5's
// src/format/test-brief.ts. The production path, from the configuration
// through each of the four launches, is
// test/program/test-brief-launch-pass-as.test.ts. Counterexamples: the
// note on a files-form command; a changed all-files brief.
//
// The mixed-list cases are new behavior with the base stub of `passAs`
// (the base ignores the field, so they fail at the package line); the
// all-files comparison is a regression guard and passes at the base.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { Revision } from "../../src/domain/ids.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import type { TestBrief } from "../../src/format/test-brief.ts"
import {
  denialsWithTests,
  denialsWithoutTests,
} from "./codex-denials-goldens.ts"
import {
  occurrences,
  packageNote,
  paragraphs035,
  searchingHeading,
} from "./test-brief-035.ts"

const launcher = "/Users/o/state/tl-test.sh"

/** A Go command in the package form, with an example. */
const goCommand = {
  name: "go",
  command: ["go", "test"] as const,
  files: ["app/**/*_test.go"],
  env: {},
  timeLimitSeconds: 300,
  maxFiles: 10,
  passAs: TestArgumentForms.Package,
  example: "app/adapters/a_test.go",
}

/** A files-form command with an example. */
const unitCommand = {
  name: "unit",
  command: ["bun", "test"] as const,
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 120,
  maxFiles: 50,
  passAs: TestArgumentForms.Files,
  example: "test/a.test.ts",
}

/** A files-form command without an example. */
const scriptCommand = {
  name: "script",
  command: ["node"] as const,
  files: ["t/*.mjs"],
  env: {},
  timeLimitSeconds: 60,
  maxFiles: 1,
  passAs: TestArgumentForms.Files,
}

/** The Go command's line. */
const goLine =
  "- `go`: files matching `app/**/*_test.go`; time limit 300 s; at most " +
  "10 files per run (maxFiles 10). " +
  `Call: \`${launcher} go <file>...\`; ` +
  `e.g. \`${launcher} go app/adapters/a_test.go\`. ${packageNote}`

/** The unit command's line, as 0.3.5 writes it. */
const unitLine =
  "- `unit`: files matching `test/**/*.test.ts`; time limit 120 s; at " +
  "most 50 files per run (maxFiles 50). " +
  `Call: \`${launcher} unit <file>...\`; ` +
  `e.g. \`${launcher} unit test/a.test.ts\``

/** The script command's line, as 0.3.5 writes it. */
const scriptLine =
  "- `script`: files matching `t/*.mjs`; time limit 60 s; at most 1 " +
  `files per run (maxFiles 1). Call: \`${launcher} script <file>...\``

const implementInput = {
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: ["bun run verify"],
}

const correctInput = {
  ...implementInput,
  findingsFile: "F1.\n",
  priorHandoff: "Done.",
  tree: Revision.make("a".repeat(40)),
}

/** The four briefs, with `tests` when it holds them. */
const briefsFor = (tests: { readonly tests?: TestBrief }) =>
  [
    ["Claude implement", implementBrief({ ...implementInput, ...tests })],
    ["Claude correct", correctBrief({ ...correctInput, ...tests })],
    [
      "Codex implement",
      implementBrief({ ...implementInput, ...tests, client: Clients.Codex }),
    ],
    [
      "Codex correct",
      correctBrief({ ...correctInput, ...tests, client: Clients.Codex }),
    ],
  ] as const

const mixed: TestBrief = { launcher, commands: [goCommand, unitCommand] }
const allFiles: TestBrief = {
  launcher,
  commands: [unitCommand, scriptCommand],
}

/** `without` with `paragraphs` inserted where "What to do" ends. */
const withParagraphs = (without: string, paragraphs: string) => {
  const end = without.indexOf(searchingHeading)
  return `${without.slice(0, end)}\n\n${paragraphs}${without.slice(end)}`
}

/**
 * The brief without test commands with its Denials as a launch with test
 * commands has them: Codex's ruling-2 Denials, written out in
 * codex-denials-goldens.ts, replaced by the pre-dogfood-43b text, which a
 * brief with test commands keeps (dogfood-43b ruling 1). The Codex brief
 * holds the ruling-2 text exactly once, Claude's none.
 */
const withTestsDenials = (name: string, without: string) => {
  const parts = without.split(denialsWithoutTests)
  expect({ name, found: parts.length - 1 }).toEqual({
    name,
    found: name.startsWith("Codex") ? 1 : 0,
  })
  return parts.join(denialsWithTests)
}

describe("a package-form command in the briefs (dogfood-36 ruling 6)", () => {
  it.each(briefsFor({ tests: mixed }))(
    "%s gives the package command its note and the files command none",
    (_, text) => {
      const lines = text.split("\n")
      expect(lines).toContain(goLine)
      expect(lines).toContain(unitLine)
      expect(occurrences(text, packageNote)).toBe(1)
    },
  )

  const plain = briefsFor({})
  it.each(
    briefsFor({ tests: allFiles }).map(
      ([name, text], index) =>
        [
          name,
          text,
          plain[index]?.[1] ?? "",
          paragraphs035(
            name.startsWith("Codex") ? Clients.Codex : Clients.Claude,
            [unitLine, scriptLine],
          ),
        ] as const,
    ),
  )(
    "%s with only files-form commands is 0.3.5's byte for byte",
    (name, text, without, paragraphs) => {
      expect(without.indexOf(searchingHeading)).toBeGreaterThan(0)
      expect(text).toBe(
        withParagraphs(withTestsDenials(name, without), paragraphs),
      )
      expect(occurrences(text, packageNote)).toBe(0)
    },
  )
})
