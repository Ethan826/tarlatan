import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { ESLint, Linter } from "eslint"
import tseslint from "typescript-eslint"
import {
  emptyArrayIdentity,
  stringAndSeedIdentities,
} from "../../eslint.rules.identities.js"
import { mayImport } from "../../eslint.rules.js"
import { repositoryRoot } from "./recursion-run.ts"

const restrictedSyntax = "no-restricted-syntax"
const concatRuleId = "rigor/no-string-concatenation"
const allIdentities = [...stringAndSeedIdentities, emptyArrayIdentity]
const identity = Schema.Struct({
  selector: Schema.String,
  message: Schema.String,
})

const isIdentity = (value: unknown): boolean =>
  Schema.is(identity)(value) &&
  allIdentities.some(
    (pair) =>
      pair.selector === value.selector || pair.message === value.message,
  )

const identityOptions = (rule: unknown) =>
  Schema.is(Schema.Array(Schema.Unknown))(rule) ? rule.filter(isIdentity) : []

const baseSyntax = (block: Linter.Config): boolean =>
  (block.files?.includes("**/*.ts") ?? false) &&
  block.rules?.[restrictedSyntax] !== undefined

const configOf = (file: string) =>
  Effect.tryPromise({
    try: () => new ESLint({ cwd: repositoryRoot }).calculateConfigForFile(file),
    catch: (cause) => new Error("eslint configuration failed", { cause }),
  })

const enforced = [
  "src/domain/path-containment.ts",
  "src/domain/clients.ts",
  "src/runtime/stdout-lines.ts",
  "src/facade/main.ts",
  "src/facade/tl-test.ts",
  "docs/diagrams/onion.ts",
]

const exempt = [
  "test/format/brief-budget.test.ts",
  "test/runtime/fixtures/hold-lock.ts",
]

const bundleDirectory = `${repositoryRoot}/.claude/skills/effect-v4/lint`

const vendoredOptions = Effect.gen(function* () {
  const { verifyBundle } = yield* Effect.tryPromise({
    try: () => import("../../.claude/skills/effect-v4/lint/bundle.verify.js"),
    catch: (cause) => new Error("vendored verifier failed", { cause }),
  })
  verifyBundle(bundleDirectory)
  const { buildConfig } = yield* Effect.tryPromise({
    try: () => import("../../.claude/skills/effect-v4/lint/eslint.rules.js"),
    catch: (cause) => new Error("vendored configuration failed", { cause }),
  })
  return buildConfig({
    tsconfigRootDir: repositoryRoot,
    layers: mayImport,
    coreLayers: ["domain", "features", "format"],
    aliases: { Array: ["Arr"], Schema: ["S"] },
  })
})

describe("identity selector configuration (dogfood-49c)", () => {
  it.effect("enforces all seven selectors in each production block", () =>
    Effect.gen(function* () {
      expect(allIdentities).toHaveLength(7)
      for (const file of enforced) {
        const config = yield* configOf(file)
        const rule = config?.rules?.[restrictedSyntax]
        expect(rule?.[0], file).toBe(2)
        expect(identityOptions(rule), file).toEqual(allIdentities)
      }
    }),
  )

  it("allows array patterns and types with brackets", () => {
    const linter = new Linter()
    const reports = linter.verify(
      "const [] = [1]\nexport type Items = string[]",
      [
        {
          files: ["**/*.ts"],
          languageOptions: { parser: tseslint.parser },
          rules: {
            [restrictedSyntax]: ["error", ...allIdentities],
          },
        },
      ],
      { filename: "control.ts" },
    )
    expect(reports).toEqual([])
  })

  it.effect("exempts the test and lock-child blocks", () =>
    Effect.gen(function* () {
      for (const file of exempt) {
        const config = yield* configOf(file)
        const rule = config?.rules?.[restrictedSyntax]
        expect(rule, file).toBeDefined()
        expect(identityOptions(rule), file).toEqual([])
      }
    }),
  )

  // Dogfood-49d test fact 3: the string-concatenation rule is an error in
  // each enforced kind of file and off or absent in both exempt kinds.
  // Counterexample: the rule set in one block and missing from another.
  it.effect("turns the concatenation rule on where the selectors are", () =>
    Effect.gen(function* () {
      for (const file of enforced) {
        const config = yield* configOf(file)
        expect(config?.rules?.[concatRuleId], file).toEqual([2])
      }
      for (const file of exempt) {
        const config = yield* configOf(file)
        expect(config?.rules?.[concatRuleId]?.[0] ?? 0, file).toBe(0)
      }
    }),
  )

  it.effect("copies all seven pairs from the verified bundle", () =>
    Effect.gen(function* () {
      const config = yield* vendoredOptions
      const base = config.find(baseSyntax)
      const pairs = identityOptions(base?.rules?.[restrictedSyntax])
      expect(pairs).toHaveLength(7)
      for (const pair of allIdentities) {
        expect(pairs).toContainEqual(pair)
      }
    }),
  )
})
