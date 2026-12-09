// What every brief says a denial means (design ruling 7; dogfood-18 owner
// ruling 6): the implement and correct briefs carry the "Denials" section,
// in the owner's exact wording, after "What to do" and, since dogfood-25,
// "Searching"; the review
// brief carries the stop rule just before "Your reply", byte for byte the
// task-review brief's; and both briefs take the stop rule from the one
// Format module, which imports neither brief, read from each module's
// import declarations on the TypeScript syntax tree.
import { describe, expect, it } from "@effect/vitest"
import ts from "typescript"
import { Revision } from "../../src/domain/ids.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
  snapshotCoverage,
} from "../../src/format/brief.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"
import { searchingSection } from "./brief-fixtures.ts"

const tree = Revision.make("a".repeat(40))
const base = Revision.make("b".repeat(40))

/** The section in the owner's wording (dogfood-18 ruling 6), written out here.
 * */
const denials =
  "## Denials\n\n" +
  "Bash runs only the commands named above. Read and edit files inside\n" +
  "the working directory with the Read, Edit and Write tools: when Bash\n" +
  "refuses such a read or edit, use those tools instead. When the effect\n" +
  "itself is refused (a path outside the working directory, a protected\n" +
  "path, the purpose of a refused command such as `git commit`), quote\n" +
  "the denial in your handoff and stop. A warning that a tool could not\n" +
  "write a temporary or cache file, when the command still ran and\n" +
  "printed its result, is not a denial: note it and continue. Do not\n" +
  "delete files: list each file to delete in your handoff, and the\n" +
  "coordinator deletes it.\n"

/** The stop rule's section as the task-review brief has carried it since
 * 2026-12-03, with the owner's 2026-12-01 routing ruling and the
 * incomplete-review marker since dogfood-26 (its ruling 11). */
const stopSection =
  "## If something is denied\n\n" +
  "If a read is denied, that is routing, not a stop: read the same file\n" +
  "with another command you are allowed, or with your file-reading tool.\n" +
  "If the effect itself is denied (a path outside the working directory,\n" +
  "a protected path, the purpose of a refused command), quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue. If you stop before the review is done,\n" +
  "write the line `Review incomplete: <reason>` on its own line, outside\n" +
  "any fence or quote, directly before your final JSON block, so the\n" +
  "review is not read as passing.\n\n"

/** The stop rule's first line, which no brief module writes itself. */
const stopRuleStart =
  "If a read is denied, that is routing, not a stop: read the same file"

const implement = implementBrief({
  task: "T.\n",
  rulings: [],
  checkCommands: ["bun run verify"],
})
const correct = correctBrief({
  task: "T.\n",
  rulings: [],
  findingsFile: "F.\n",
  priorHandoff: "",
  tree,
  checkCommands: [],
})
const review = reviewBrief({
  task: "T.\n",
  rulings: [],
  tree,
  baseRevision: base,
  changedPaths: [],
  lastHandoff: "",
  coverage: snapshotCoverage,
})
const taskReview = taskReviewBrief({
  task: "T.\n",
  includeCopies: [],
  headRevision: tree,
  worktree: new WorktreeClean(),
  rulings: [],
})

/** The module specifiers `source` imports, read from its import declarations.
 * */
const importsOf = (source: string): ReadonlyArray<string> =>
  ts
    .createSourceFile("module.ts", source, ts.ScriptTarget.ES2022, true)
    .statements.filter(ts.isImportDeclaration)
    .map((declaration) =>
      ts.isStringLiteral(declaration.moduleSpecifier)
        ? declaration.moduleSpecifier.text
        : "",
    )

/** The names `source` imports from `specifier`. */
const namesFrom = (source: string, specifier: string): ReadonlyArray<string> =>
  ts
    .createSourceFile("module.ts", source, ts.ScriptTarget.ES2022, true)
    .statements.filter(ts.isImportDeclaration)
    .filter(
      (declaration) =>
        ts.isStringLiteral(declaration.moduleSpecifier) &&
        declaration.moduleSpecifier.text === specifier,
    )
    .flatMap((declaration) => {
      const bindings = declaration.importClause?.namedBindings
      return bindings !== undefined && ts.isNamedImports(bindings)
        ? bindings.elements.map((element) => element.name.text)
        : []
    })

const sources = rawTexts(
  import.meta.glob<RawModule>(
    "../../src/format/{brief,task-review-brief,denials}.ts",
    { query: "?raw", eager: true },
  ),
)
const source = (name: string) => sources[`../../src/format/${name}.ts`] ?? ""

describe("the briefs' denial rules", () => {
  it(
    "ends the implement and correct briefs with the Denials section, after " +
      "What to do and, since dogfood-25, Searching",
    () => {
      expect(
        implement.endsWith(
          `\`bun run verify\`. They run in the Bash sandbox, with no network ` +
            `and the git directories read-only; give the Bash tool a timeout ` +
            `of 600000 ms.\n\n${searchingSection}\n\n${denials}`,
        ),
      ).toBe(true)
      expect(
        correct.endsWith(`you left open.\n\n${searchingSection}\n\n${denials}`),
      ).toBe(true)
    },
  )

  it(
    "puts the stop rule in the review brief just before Your reply, byte " +
      "for byte the task-review brief's",
    () => {
      expect(review).toContain(
        `Handoff from the previous step\n\n(empty)\n\n${stopSection}## Your ` +
          `reply\n`,
      )
      expect(taskReview).toContain(stopSection)
      expect(review).not.toContain("## Denials")
    },
  )

  it(
    "takes the stop rule in both briefs from denials.ts, which imports " +
      "neither brief",
    () => {
      expect(namesFrom(source("brief"), "./denials.ts")).toContain(
        "reviewerDenialRule",
      )
      expect(namesFrom(source("task-review-brief"), "./denials.ts")).toEqual([
        "reviewerDenialRule",
      ])
      expect(importsOf(source("denials"))).toEqual([
        "effect",
        "../domain/protected-names.ts",
      ])
      expect(source("task-review-brief")).not.toContain(stopRuleStart)
      expect(source("brief")).not.toContain(stopRuleStart)
    },
  )
})
