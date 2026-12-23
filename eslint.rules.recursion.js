// The rules from the vendored skills lint bundle: the recursion rule
// (dogfood-49b2), `rigor/no-unbounded-recursion` at severity 2 on every
// `.ts` file under `src/`, with no approved recursions; and the
// string-concatenation rule (dogfood-49d), `rigor/no-string-concatenation`
// at severity 2 on every linted `.ts` file outside `test/`.
//
// Task ruling 2: this module imports only the bundle's verifier at first,
// checks the whole bundle against its manifest (`bundle.json`), and loads
// the rules with dynamic imports only after that returns. A vendored file
// changed in any way, even by a comment line, fails the lint with the
// verifier's error before either rule loads. VENDORED.json and
// test/docs/vendored-skills.test.ts pin the manifest itself.
//
// ESLint refuses two different plugin objects under one name for one file,
// so both rules sit in one `rigor` plugin object that both config blocks
// name (dogfood-49d, ruling 5).
//
// eslint.config.js and lint-fixtures/eslint.config.js both take the rules
// from `recursionConfig` and `concatConfig`, so the must-fail fixtures run
// the production setup. Tarlatan uses only these two rules and the audit
// (`bun run recursion`) from the bundle. Tarlatan enforces the
// identity-value rules through eslint.rules.identities.js, which a parity
// test compares with the bundle.
import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { verifyBundle } from "./.claude/skills/effect-v4/lint/bundle.verify.js"

const bundleUrl = new URL("./.claude/skills/effect-v4/lint/", import.meta.url)

verifyBundle(fileURLToPath(bundleUrl))

const recursionUrl = new URL("recursion.rule.js", bundleUrl)
const { recursionRule } = await import(recursionUrl.href)
const concatUrl = new URL("concat.rule.js", bundleUrl)
const { concatRule } = await import(concatUrl.href)

/** The one plugin object that holds both of the bundle's rules. */
const rigor = {
  rules: {
    "no-unbounded-recursion": recursionRule,
    "no-string-concatenation": concatRule,
  },
}

/** The rule's id, as the audit and the fixtures name it. */
export const recursionRuleId = "rigor/no-unbounded-recursion"

/** The string-concatenation rule's id. */
export const concatRuleId = "rigor/no-string-concatenation"

/** The directory, under the project root, that the rule and audit scan. */
export const recursionSourceRoot = "src"

/**
 * The config block that turns the rule on for `src/**\/*.ts` under `root`.
 * The audit compares `projectRoot` with the canonical path of its
 * `--root`, so `root` is resolved through symbolic links here. There are
 * no approvals: an approval changes this array, the owner's manifest and
 * CI together (task ruling 2).
 */
export const recursionConfig = (root) => ({
  files: [`${recursionSourceRoot}/**/*.ts`],
  plugins: { rigor },
  rules: {
    [recursionRuleId]: [
      2,
      {
        projectRoot: realpathSync(root),
        sourceRoot: recursionSourceRoot,
        boundedRecursions: [],
      },
    ],
  },
})

/**
 * The config block that turns the string-concatenation rule on for every
 * linted `.ts` file outside `test/` (dogfood-49d, ruling 6): the core,
 * canonical and runtime modules, the CLI entry points and `docs/diagrams/`.
 * Tests and the lock child under `test/` are exempt, as the bundle's
 * `testFiles` are.
 */
export const concatConfig = {
  files: ["**/*.ts"],
  ignores: ["test/**"],
  plugins: { rigor },
  rules: { [concatRuleId]: 2 },
}
