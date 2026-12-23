// Dogfood-49b2 test fact 2 and task ruling 5 (task review F5): the
// production configuration turns rigor/no-unbounded-recursion on for
// `src/` at severity 2 with no approvals, and the lint fixtures run the
// same rule object with the same options but their own root.
//
// Fact 2: a temporary copy of the project (eslint.config.js and the
// eslint.rules*.js modules beside it, package.json, tsconfig.json, src/
// and the vendored lint bundle, byte for byte, with node_modules linked)
// gets a self call appended to one src/ file. Linting the copy through its
// own
// eslint.config.js reports that function once, as an error with an
// `unapproved-scc` diagnostic on its line, and reports nothing of the rule
// in an untouched file linted beside it. Counterexample: the rule
// configured for lint-fixtures/ only, or at warning severity.
// Dogfood-49d fact 3 adds a `+` of two strings to the same copy: the
// string-concatenation rule reports it once, as an error on its line, and
// nothing in the control. Counterexample: a rule of that name that does
// nothing.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { ESLint, type Linter } from "eslint"
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { repositoryRoot, withDirectory } from "./recursion-run.ts"

/** The rule's id. */
const ruleId = "rigor/no-unbounded-recursion"

/** The lint fixtures' root. */
const fixtureRoot = `${repositoryRoot}/lint-fixtures`

/** The src/ file the probe is appended to, and one left as it is. */
const target = "src/domain/protected-names.ts"
const control = "src/domain/path-containment.ts"

/** The lint bundle's directory under the project. */
const bundle = ".claude/skills/effect-v4/lint"

/** A recursive function, appended to the copy of `target`. */
const probe = [
  "",
  "/** A self call the recursion test adds (dogfood-49b2). */",
  "export const probeDepth = (n: number): number =>",
  "  n <= 0 ? 0 : 1 + probeDepth(n - 1)",
  "",
].join("\n")

/** The string-concatenation rule's id (dogfood-49d). */
const concatRuleId = "rigor/no-string-concatenation"

/** A `+` of two strings, appended to the copy of `target` (fact 3). */
const joinProbe = [
  "",
  "/** A join of two strings the concatenation test adds (dogfood-49d). */",
  "export const probeJoin = (left: string, right: string): string =>",
  "  left + right",
  "",
].join("\n")

/** ESLint did not run. */
class LintFailed extends Schema.TaggedError<LintFailed>()("LintFailed", {
  reason: Schema.String,
}) {}

/** Whether `name` is the configuration or one of its rule modules. */
const isConfigModule = (name: string): boolean =>
  name === "eslint.config.js" ||
  (name.startsWith("eslint.rules") && name.endsWith(".js"))

/** Copies the project's lint setup and src/ into `copy`. */
const copyProject = (copy: string): void => {
  const copied = [
    ...readdirSync(repositoryRoot).filter(isConfigModule),
    "package.json",
    "tsconfig.json",
    "src",
  ]
  copied.forEach((name) => {
    cpSync(`${repositoryRoot}/${name}`, `${copy}/${name}`, { recursive: true })
  })
  mkdirSync(`${copy}/.claude/skills/effect-v4`, { recursive: true })
  cpSync(`${repositoryRoot}/${bundle}`, `${copy}/${bundle}`, {
    recursive: true,
  })
  symlinkSync(`${repositoryRoot}/node_modules`, `${copy}/node_modules`)
}

/** Whether `line` declares the probe. */
const isProbeLine = (line: string) => line.startsWith("export const probeDepth")

/** Whether `line` holds the join probe's `+`. */
const isJoinLine = (line: string) => line === "  left + right"

/** Appends both probes to the copy's `target`; returns each probe's line. */
const addProbe = (copy: string) => {
  const original = readFileSync(`${copy}/${target}`, "utf8")
  const text = `${original}${probe}${joinProbe}`
  writeFileSync(`${copy}/${target}`, text)
  const lines = text.split("\n")
  return {
    line: lines.findIndex(isProbeLine) + 1,
    joinLine: lines.findIndex(isJoinLine) + 1,
  }
}

/** What a report of the rule says, for comparison. */
interface Report {
  readonly line: number
  readonly severity: number
  readonly unapproved: boolean
}

/** Whether `found` is the recursion rule's. */
const isRecursion = (found: Linter.LintMessage) => found.ruleId === ruleId

/** The parts of `found` the test compares. */
const reportOf = (found: Linter.LintMessage): Report => ({
  line: found.line,
  severity: found.severity,
  unapproved: found.message.includes('"category":"unapproved-scc"'),
})

/** The rule's reports in `result`. */
const reportsIn = (
  result: ESLint.LintResult | undefined,
): ReadonlyArray<Report> =>
  (result?.messages ?? []).filter(isRecursion).map(reportOf)

/** Whether `found` is the concatenation rule's. */
const isJoin = (found: Linter.LintMessage) => found.ruleId === concatRuleId

/** The concatenation rule's reports in `result`, by line and severity. */
const joinsIn = (result: ESLint.LintResult | undefined) =>
  (result?.messages ?? [])
    .filter(isJoin)
    .map(({ line, severity }) => ({ line, severity }))

/** Both rules' reports in a probed copy's `target` and `control`. */
interface Probed {
  readonly line: number
  readonly joinLine: number
  readonly target: ReadonlyArray<Report>
  readonly control: ReadonlyArray<Report>
  readonly targetJoins: ReturnType<typeof joinsIn>
  readonly controlJoins: ReturnType<typeof joinsIn>
}

/** Lints `files` under `cwd` through the configuration found there. */
const lint = (cwd: string, files: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: () => new ESLint({ cwd }).lintFiles([...files]),
    catch: (cause) => new LintFailed({ reason: String(cause) }),
  })

/** The rule's reports in `target` and `control` of a probed copy. */
const probedReports = (copy: string) =>
  Effect.gen(function* () {
    copyProject(copy)
    const { line, joinLine } = addProbe(copy)
    const results = yield* lint(copy, [target, control])
    const byFile = (file: string) =>
      results.find((result) => result.filePath === `${copy}/${file}`)
    return {
      line,
      joinLine,
      target: reportsIn(byFile(target)),
      control: reportsIn(byFile(control)),
      targetJoins: joinsIn(byFile(target)),
      controlJoins: joinsIn(byFile(control)),
    }
  })

/** The rule's reports from a probed copy, in a directory then removed. */
const probed = withDirectory("tl-recursion-copy-", probedReports)

/**
 * Each probe is reported once, as an error on its line, by its own rule;
 * the control not (dogfood-49d fact 3 adds the join).
 */
const expectProbeReported = (reports: Probed): void => {
  expect(reports.target).toEqual([
    { line: reports.line, severity: 2, unapproved: true },
  ])
  expect(reports.control).toEqual([])
  expect(reports.targetJoins).toEqual([{ line: reports.joinLine, severity: 2 }])
  expect(reports.controlJoins).toEqual([])
}

/** The effective configuration of `file` under `cwd`. */
const configOf = (cwd: string, file: string) =>
  Effect.tryPromise({
    try: () => new ESLint({ cwd }).calculateConfigForFile(file),
    catch: (cause) => new LintFailed({ reason: String(cause) }),
  })

/** The rule's options for a project rooted at `root`. */
const optionsFor = (root: string) => ({
  projectRoot: realpathSync(root),
  sourceRoot: "src",
  boundedRecursions: [],
})

/** A must-fail recursion fixture, by its path under the fixture root. */
const fixtureFile = "src/runtime/recursion-self.ts"

/** The rule object `config`'s `rigor` plugin supplies. */
const ruleOf = (config: ESLint.CalculatedConfig | undefined) =>
  config?.plugins.rigor?.rules?.["no-unbounded-recursion"]

/** The timeout for a typed lint of the whole of src/. */
const lintTimeout = 300_000

describe("the recursion rule's configuration (dogfood-49b2)", () => {
  it.effect(
    "is on at severity 2 for src/ and the fixtures, with no approvals",
    () =>
      Effect.gen(function* () {
        const source = yield* configOf(repositoryRoot, "src/facade/main.ts")
        const fixture = yield* configOf(fixtureRoot, fixtureFile)
        expect(source?.rules?.[ruleId]).toEqual([2, optionsFor(repositoryRoot)])
        expect(fixture?.rules?.[ruleId]).toEqual([2, optionsFor(fixtureRoot)])
        const rule = ruleOf(source)
        expect(rule).toBeDefined()
        expect(ruleOf(fixture)).toBe(rule)
      }),
    lintTimeout,
  )

  it.effect(
    "reports a self call added to a copy of a src/ file (fact 2)",
    () => Effect.map(probed, expectProbeReported),
    lintTimeout,
  )
})
