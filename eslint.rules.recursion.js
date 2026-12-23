// The recursion rule from the vendored skills lint bundle (dogfood-49b2):
// `rigor/no-unbounded-recursion` at severity 2 on every `.ts` file under
// `src/`, with no approved recursions.
//
// Task ruling 2: this module imports only the bundle's verifier at first,
// checks the whole bundle against its manifest (`bundle.json`), and loads
// the rule with a dynamic import only after that returns. A vendored file
// changed in any way, even by a comment line, fails the lint with the
// verifier's error before the rule loads. VENDORED.json and
// test/docs/vendored-skills.test.ts pin the manifest itself.
//
// eslint.config.js and lint-fixtures/eslint.config.js both take the rule
// from `recursionConfig`, so the must-fail fixtures run the production
// setup. Tarlatan uses only this rule and the audit (`bun run recursion`)
// from the bundle. Tarlatan enforces the identity-value rules through
// eslint.rules.identities.js, which a parity test compares with the bundle.
// The string-concatenation rule waits for dogfood-49d.
import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { verifyBundle } from "./.claude/skills/effect-v4/lint/bundle.verify.js"

const bundleUrl = new URL("./.claude/skills/effect-v4/lint/", import.meta.url)

verifyBundle(fileURLToPath(bundleUrl))

const ruleUrl = new URL("recursion.rule.js", bundleUrl)
const { recursionRule } = await import(ruleUrl.href)

/** The rule's id, as the audit and the fixtures name it. */
export const recursionRuleId = "rigor/no-unbounded-recursion"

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
  plugins: { rigor: { rules: { "no-unbounded-recursion": recursionRule } } },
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
