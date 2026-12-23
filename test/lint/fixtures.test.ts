// Gate integrity for the lint rules (skill gate-integrity): each rule group
// has a must-fail fixture under lint-fixtures/ that has to produce the named
// rule, and the clean controls have to pass. A fixture missing from the
// manifest fails the test, so a new fixture cannot sit unchecked.
import { layer, expect } from "@effect/vitest"
import { Effect, Context, Layer } from "effect"
import { ESLint } from "eslint"
import { type Expected, closedNames, nameLine } from "./fixture-expectations.ts"
import { mustFailComments } from "./fixture-must-fail-comments.ts"
import {
  concatReports,
  concatRuleId,
  mustFailConcat,
} from "./fixture-must-fail-concat.ts"
import { mustFailIdentities } from "./fixture-identities.ts"
import { mustFailEntries } from "./fixture-must-fail-entries.ts"
import { mustFailRecursion } from "./fixture-must-fail-recursion.ts"
import { mustFailStyle } from "./fixture-must-fail-style.ts"
import { mustFailSyntax } from "./fixture-must-fail-syntax.ts"
import { isReported, parseErrorsIn } from "./fixture-reports.ts"

const mustFail: Record<string, ReadonlyArray<Expected>> = {
  ...mustFailSyntax,
  ...mustFailStyle,
  ...mustFailEntries,
  ...mustFailComments,
  ...mustFailRecursion,
  ...mustFailIdentities,
  ...mustFailConcat,
}

const clean: ReadonlyArray<string> = [
  "src/domain/ok.ts",
  "src/domain/control.ts",
  "src/domain/literals-named.ts",
  "src/domain/clients.ts",
  "src/domain/attributes.ts",
  "src/domain/roles.ts",
  "src/features/names-ok.ts",
  "src/domain/effect-modules.ts",
  "src/runtime/native-ok.ts",
  "src/runtime/recursion-ok.ts",
  "src/runtime/identities-ok.ts",
  "src/runtime/concat-ok.ts",
  "src/format/ok.ts",
  "test/relaxed.ts",
]

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }

const fixtureRoot = `${process.cwd()}/lint-fixtures`

class LintFailed extends Error {}

// The fixtures are linted once and the result shared by every test below.
// Linting them once per test broke in CI: CI=true puts typescript-eslint in
// single-run mode, which treats a second parse of the same file in one
// process as an autofix pass and parses it in an isolated program without
// lint-fixtures/tsconfig.json (no strict, no lib, no `effect` types).
class LintedFixtures extends Context.Service<
  LintedFixtures,
  Readonly<Record<string, ESLint.LintResult>>
>()("LintedFixtures") {}

const lintFixtures = Effect.gen(function* () {
  const eslint = new ESLint({ cwd: fixtureRoot })
  const results = yield* Effect.tryPromise({
    try: () =>
      eslint.lintFiles(["src/**/*.ts", "test/**/*.ts", "scripts/**/*.js"]),
    catch: (cause) => new LintFailed("eslint did not run", { cause }),
  })
  return Object.fromEntries(
    results.map((result) => [
      result.filePath.slice(fixtureRoot.length + 1),
      result,
    ]),
  )
})

const lintedFixtures = Layer.effect(LintedFixtures, lintFixtures)

type Linted = Readonly<Record<string, ESLint.LintResult>>

// The checks below are named helpers so the tests stay within the nesting
// limit (max-nested-callbacks); the shared ones are in fixture-reports.ts.
const missingIn = (linted: Linted): ReadonlyArray<string> =>
  Object.entries(mustFail).flatMap(([file, expected]) =>
    expected.flatMap((want) =>
      isReported(linted[file], want)
        ? []
        : [
            `${file}:${String(want.line ?? "")} ` +
              `${String(want.ruleId)} ${want.message ?? ""}`,
          ],
    ),
  )

const reportedIn = (linted: Linted): ReadonlyArray<string> =>
  Object.entries(mustFail).flatMap(([file]) =>
    (linted[file]?.messages ?? []).map(
      (found) => `${file}: ${found.ruleId ?? "parse"}: ${found.message}`,
    ),
  )

const dirtyIn = (linted: Linted): ReadonlyArray<string> =>
  clean.flatMap((file) => {
    const result = linted[file]
    return result === undefined
      ? [`${file}: not linted`]
      : result.messages.map(
          (found) =>
            `${file}:${String(found.line)}: ` +
            `${found.ruleId ?? "parse"}: ${found.message}`,
        )
  })

const identityReports = (result: ESLint.LintResult | undefined) =>
  (result?.messages ?? [])
    .filter((found) => found.ruleId === "no-restricted-syntax")
    .map(({ ruleId, severity, line, message }) => ({
      ruleId,
      severity,
      line,
      message,
    }))

// Dogfood-49d test facts 1 and 2: the string-concatenation rule's reports
// in every linted fixture, and the ones concatReports expects there (none
// in any other fixture), compared exactly by rule id, severity, line and
// message.
const concatReportsIn = (result: ESLint.LintResult | undefined) =>
  (result?.messages ?? [])
    .filter((found) => found.ruleId === concatRuleId)
    .map(({ ruleId, severity, line, message }) => ({
      ruleId,
      severity,
      line,
      message,
    }))

const concatFound = (linted: Linted) =>
  Object.fromEntries(
    Object.entries(linted).map(([file, result]) => [
      file,
      concatReportsIn(result),
    ]),
  )

const concatExpected = (linted: Linted) =>
  Object.fromEntries(
    Object.keys(linted).map((file) => [file, concatReports[file] ?? []]),
  )

layer(lintedFixtures, { timeout: 120_000 })("lint fixtures", (it) => {
  it(
    "each closed vocabulary name has its own line in the bare-names " +
      "fixture",
    () => {
      const lines = closedNames.map(nameLine)
      expect({
        unlisted: lines.filter((line) => line === 0),
        distinct: new Set(lines).size,
      }).toEqual({ unlisted: [], distinct: 91 })
    },
  )
  it.effect(
    "every fixture is a listed must-fail or a listed clean control",
    () =>
      Effect.gen(function* () {
        const found = Object.keys(yield* LintedFixtures).sort()
        expect(found).toEqual([...Object.keys(mustFail), ...clean].sort())
      }),
    120_000,
  )

  it.effect(
    "each must-fail fixture reports its expected rule, and no parse error",
    () =>
      Effect.gen(function* () {
        const linted = yield* LintedFixtures
        const missing = missingIn(linted)
        const parseErrors = parseErrorsIn(mustFail, linted)
        const reported = reportedIn(linted)
        expect({
          missing,
          reported: missing.length === 0 ? [] : reported,
        }).toEqual({
          missing: [],
          reported: [],
        })
        expect(parseErrors).toEqual([])
      }),
    120_000,
  )

  it.effect(
    "each identity expression reports exactly its own error",
    () =>
      Effect.gen(function* () {
        const linted = yield* LintedFixtures
        for (const [file, expected] of Object.entries(mustFailIdentities)) {
          expect(identityReports(linted[file]), file).toEqual(expected)
        }
      }),
    120_000,
  )

  it.effect(
    "each string join reports exactly its own error, and nothing else does",
    () =>
      Effect.gen(function* () {
        const linted = yield* LintedFixtures
        expect(concatFound(linted)).toEqual(concatExpected(linted))
      }),
    120_000,
  )

  it.effect(
    "each clean control reports nothing",
    () =>
      Effect.gen(function* () {
        const linted = yield* LintedFixtures
        const dirty = dirtyIn(linted)
        expect(dirty).toEqual([])
      }),
    120_000,
  )
})
