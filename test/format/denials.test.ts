// What every brief says a denial means (design ruling 7; dogfood-18 owner
// ruling 6): the implement and correct briefs carry the "Denials" section,
// in the owner's exact wording, after "What to do" and, since dogfood-25,
// "Searching"; each review brief carries its client's stop rule, and
// both briefs take the stop rules from the one Format module, which imports
// neither brief, checked on the TypeScript syntax tree's import declarations.
import { describe, expect, it } from "@effect/vitest"
import ts from "typescript"
import { Clients } from "../../src/domain/clients.ts"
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
import { incompleteWorkParagraph } from "./work-incomplete-brief.ts"

const tree = Revision.make("a".repeat(40))
const base = Revision.make("b".repeat(40))

/** The section in the owner's wording (dogfood-18 ruling 6),
 * written out here. */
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
  "A task fact you cannot verify with the commands you are allowed is\n" +
  "not a reason to stop: name it in your reply (as a finding if it\n" +
  "matters), and continue.\n" +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue. If you stop before the review is done,\n" +
  "write the line `Review incomplete: <reason>` on its own line, outside\n" +
  "any fence or quote, directly before your final JSON block, so the\n" +
  "review is not read as passing.\n\n"

/**
 * The Codex reviewer's stop rule (dogfood-33 ruling 5), written out: the
 * routing and the stop as before, the exception for a failed temporary or
 * cache write replaced by `$TMPDIR`, and the marker.
 */
const codexStopRule =
  "If a read is denied, that is routing, not a stop: read the same file\n" +
  "with another command you are allowed, or with your file-reading tool.\n" +
  "If the effect itself is denied (a path outside the working directory,\n" +
  "a protected path, the purpose of a refused command), quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A task fact you cannot verify with the commands you are allowed is\n" +
  "not a reason to stop: name it in your reply (as a finding if it\n" +
  "matters), and continue.\n" +
  "Put temporary files and caches under `$TMPDIR`; if a write you make\n" +
  "anywhere else is refused, that is a denial. A write refused under\n" +
  "`$TMPDIR` is not expected: it is a denial too, not a reason to write\n" +
  "elsewhere.\n" +
  "Process listing (`ps`, `pgrep`, `top`) is not available in the\n" +
  "sandbox, so run each check in the foreground, bounded where you can\n" +
  "(for example `timeout 600 <command>`), and read its output; never\n" +
  "start a check in the background to watch it. In a `sh` or `bash`\n" +
  "script, write a here-document's input to a file under `$TMPDIR`\n" +
  "instead (zsh's here-documents work). If a check cannot finish or\n" +
  "cannot run for one of these reasons, or a command fails because a\n" +
  "tool it runs was refused a write, a process list or a system service\n" +
  "outside `$TMPDIR` (a cache, a shim, a token, `ps`), that is not a\n" +
  "denial and not a reason to stop: report that check as not runnable in\n" +
  "the sandbox, with the error, and continue the review; the owner's\n" +
  "check runs the full suite.\n" +
  "Diagnostics from git, `python3`, `xcrun`, `xcodebuild` or another\n" +
  "Xcode tool, such as a cache file it could not create or a cache or\n" +
  "fs-event warning, are harmless when the command succeeds, and are not\n" +
  "a denial.\n" +
  "A denied effect of your own (a write you aim outside `$TMPDIR`, or at\n" +
  "a protected path) still stops the review, as above. If you\n" +
  "stop before the review is done, write the line\n" +
  "`Review incomplete: <reason>` on its own line, outside any fence or\n" +
  "quote, directly before your final JSON block, so the\n" +
  "review is not read as passing.\n\n"

/** The Codex session review's sandbox sentence (dogfood-33 ruling 5). */
const codexSandbox =
  "Your commands run in a sandbox. You may read the working directory and\n" +
  "the git directories, but not Codex's home. You may also create, write\n" +
  "and read temporary files under `$TMPDIR`; nothing else is writable,\n" +
  "and there is no network.\n"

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
const reviewInput = {
  task: "T.\n",
  rulings: [],
  tree,
  baseRevision: base,
  changedPaths: [],
  lastHandoff: "",
  coverage: snapshotCoverage,
}
const review = reviewBrief(reviewInput)
const codexReview = reviewBrief({ ...reviewInput, client: Clients.Codex })
const taskReview = taskReviewBrief({
  client: Clients.Codex,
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
    "../../src/format/{brief,task-review-brief,denials,reviewer-denials}.ts",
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
      const suffix =
        `you left open.\n\n${incompleteWorkParagraph}\n\n` +
        `${searchingSection}\n\n${denials}`
      expect(correct.endsWith(suffix)).toBe(true)
    },
  )

  it(
    "puts the stop rule in the review brief just before Your reply; " +
      "Claude's keeps its bytes, and the Codex review and task-review " +
      "briefs share the Codex variant (dogfood-33 ruling 5)",
    () => {
      expect(review).toContain(
        `Handoff from the previous step\n\n(empty)\n\n${stopSection}## Your ` +
          `reply\n`,
      )
      expect(codexReview).toContain(
        `Handoff from the previous step\n\n(empty)\n\n` +
          `## If something is denied\n\n${codexSandbox}${codexStopRule}` +
          `## Your reply\n`,
      )
      expect(taskReview).toContain(
        `## If something is denied\n\n${codexStopRule}## Questions\n`,
      )
      expect(taskReview).not.toContain(stopSection)
      expect(taskReview).not.toContain(codexSandbox)
      expect(codexReview).not.toContain(stopSection)
      expect(review).not.toContain("## Denials")
      expect(codexReview).not.toContain("## Denials")
    },
  )

  it(
    "takes the stop rule in both briefs from denials.ts, which imports " +
      "neither brief",
    () => {
      expect(namesFrom(source("brief"), "./denials.ts")).toContain(
        "reviewDenials",
      )
      expect(namesFrom(source("task-review-brief"), "./denials.ts")).toEqual([
        "codexReviewerDenialRule",
        "reviewerDenialRule",
      ])
      expect(importsOf(source("denials"))).toEqual([
        "effect",
        "../domain/clients.ts",
        "./reviewer-denials.ts",
      ])
      expect(importsOf(source("reviewer-denials"))).toEqual([])
      expect(source("task-review-brief")).not.toContain("`$TMPDIR`; a write")
      expect(source("brief")).not.toContain("`$TMPDIR`; a write")
      expect(source("task-review-brief")).not.toContain(stopRuleStart)
      expect(source("brief")).not.toContain(stopRuleStart)
    },
  )
})
