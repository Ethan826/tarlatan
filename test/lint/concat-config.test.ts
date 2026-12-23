// Dogfood-49d test facts 3, 4 and 5: the string-concatenation rule's
// object, the recursion rule beside it, and the order in which the
// configuration loads the rule.
//
// Fact 3 (the rule object): the production configuration of a src/ file and
// the lint fixtures' configuration hold one rule object, and it is the
// vendored `concatRule`. ESLint loads each configuration with the runtime's
// own module loader, which this test's imports do not share, so a
// configuration in a temporary directory imports `concat.rule.js` by its
// file URL and ESLint loads it too: the module cache gives every importer
// of that URL the same object. Counterexample: a rule of the right name
// written in the configuration, or a copy of the vendored file.
//
// Fact 4: beside it, in the one `rigor` plugin object they share, the
// recursion rule keeps its severity, its options and its object (the
// fixtures' too) in a src/ file's configuration, and stays absent from
// docs/ and test/. Counterexample: one rule displacing the other in the
// plugin, or the recursion rule spread to more files.
//
// Fact 5 (task review F3): eslint.rules.recursion.js names `concat.rule.js`
// only after its call of `verifyBundle`, in the dynamic `import()` that
// loads the rule, and imports it statically nowhere. Counterexample: the
// rule's module run before the bundle is verified.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { ESLint } from "eslint"
import { readFileSync, realpathSync, writeFileSync } from "node:fs"
import { repositoryRoot, withDirectory } from "./recursion-run.ts"

/** The configuration module that loads the bundle's rules. */
const configModule = `${repositoryRoot}/eslint.rules.recursion.js`

/** The vendored lint bundle. */
const bundle = `${repositoryRoot}/.claude/skills/effect-v4/lint`

/** The vendored rule's file name, and its file. */
const ruleFile = "concat.rule.js"
const vendoredRule = `${bundle}/${ruleFile}`

/** The rule's name in the `rigor` plugin. */
const ruleName = "no-string-concatenation"

/** The timeout for loading a typed configuration. */
const configTimeout = 300_000

/** ESLint did not run. */
class LintFailed extends Schema.TaggedError<LintFailed>()("LintFailed", {
  reason: Schema.String,
}) {}

/** The effective configuration of `file` under `cwd`. */
const configOf = (cwd: string, file: string) =>
  Effect.tryPromise({
    try: () => new ESLint({ cwd }).calculateConfigForFile(file),
    catch: (cause) => new LintFailed({ reason: String(cause) }),
  })

/** A configuration that imports the vendored rule by its file URL alone. */
const vendoredConfig = [
  'import { pathToFileURL } from "node:url"',
  `const rule = pathToFileURL(${JSON.stringify(vendoredRule)}).href`,
  "const { concatRule } = await import(rule)",
  "export default [",
  '  { files: ["**/*.ts"], plugins: { vendored: { rules: { concatRule } } } },',
  "]",
  "",
].join("\n")

/** The rule object the vendored file exports, as ESLint's loader has it. */
const vendored = withDirectory("tl-concat-rule-", (directory) =>
  Effect.gen(function* () {
    writeFileSync(`${directory}/package.json`, '{ "type": "module" }\n')
    writeFileSync(`${directory}/eslint.config.js`, vendoredConfig)
    const config = yield* configOf(directory, "probe.ts")
    return config?.plugins.vendored?.rules?.concatRule
  }),
)

/** The rule object `config`'s `rigor` plugin supplies. */
const ruleOf = (config: ESLint.CalculatedConfig | undefined) =>
  config?.plugins.rigor?.rules?.[ruleName]

/** The two rules' ids, and the recursion rule's production options. */
const concatId = `rigor/${ruleName}`
const recursionId = "rigor/no-unbounded-recursion"
const recursionOptions = {
  projectRoot: realpathSync(repositoryRoot),
  sourceRoot: "src",
  boundedRecursions: [],
}

/** A test file, which neither rule covers. */
const testFile = "test/lint/concat-config.test.ts"

/** The recursion rule object `config`'s `rigor` plugin supplies. */
const recursionOf = (config: ESLint.CalculatedConfig | undefined) =>
  config?.plugins.rigor?.rules?.["no-unbounded-recursion"]

/** The module's text with its whole-line comments removed. */
const codeOf = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n")

describe("the concatenation rule's object and loading (dogfood-49d)", () => {
  it.effect(
    "is the vendored concatRule in production and in the fixtures",
    () =>
      Effect.gen(function* () {
        const source = yield* configOf(repositoryRoot, "src/facade/main.ts")
        const fixture = yield* configOf(
          `${repositoryRoot}/lint-fixtures`,
          "src/runtime/concat.ts",
        )
        const rule = yield* vendored
        expect(rule).toBeDefined()
        expect(ruleOf(source)).toBe(rule)
        expect(ruleOf(fixture)).toBe(rule)
      }),
    configTimeout,
  )

  it.effect(
    "leaves the recursion rule's severity, options, object and scope",
    () =>
      Effect.gen(function* () {
        const source = yield* configOf(repositoryRoot, "src/facade/main.ts")
        const fixture = yield* configOf(
          `${repositoryRoot}/lint-fixtures`,
          "src/runtime/recursion-self.ts",
        )
        const docs = yield* configOf(repositoryRoot, "docs/diagrams/onion.ts")
        const tests = yield* configOf(repositoryRoot, testFile)
        expect(source?.rules?.[recursionId]).toEqual([2, recursionOptions])
        expect(source?.rules?.[concatId]).toEqual([2])
        const recursion = recursionOf(source)
        expect(recursion).toBeDefined()
        expect(recursionOf(fixture)).toBe(recursion)
        expect(ruleOf(source)).not.toBe(recursion)
        expect(docs?.rules?.[recursionId]).toBeUndefined()
        expect(tests?.rules?.[recursionId]).toBeUndefined()
      }),
    configTimeout,
  )

  it("is imported only dynamically, after the bundle is verified", () => {
    const code = codeOf(readFileSync(configModule, "utf8"))
    const verified = code.search(/^verifyBundle\(/mu)
    const loaded = code.search(/await import\(concatUrl\.href\)/u)
    const named = code.indexOf(ruleFile)
    expect(verified).toBeGreaterThan(0)
    expect(code.lastIndexOf(ruleFile)).toBe(named)
    expect(named).toBeGreaterThan(verified)
    expect(loaded).toBeGreaterThan(named)
    expect(code).not.toMatch(/^import[^(]*concat\.rule\.js/mu)
  })
})
