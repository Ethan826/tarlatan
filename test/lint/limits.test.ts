// Gate integrity for the size limits (eslint.limits.rules.js; skill
// readable-functional-code, rules 6 and 7): each rule has a must-fail
// fixture under lint-fixtures/limits/ that must produce exactly the listed
// reports, and a near-miss fixture at the limit that must produce none. A
// fixture missing from the manifest fails the test.
import { expect, layer } from "@effect/vitest"
import { Context, Effect, Layer } from "effect"
import { ESLint } from "eslint"

/** One report as `line rule: message`, the rule `null` for a core notice. */
const report = (line: number, ruleId: string | null, message: string) =>
  `${String(line)} ${String(ruleId)}: ${message}`

const tooLong = (line: number) =>
  report(
    line,
    "max-lines",
    "File has too many lines (251). Maximum allowed is 250.",
  )

const tooWide = (line: number) =>
  report(line, "limits/line-width", "Line has 81 characters; the limit is 80.")

/** A budget report on the declaration that starts at `line`. */
const overBudget =
  (rule: string, noun: string, limit: number) =>
  (line: number, name: string, value: number) =>
    report(
      line,
      `limits/${rule}`,
      `Top-level declaration '${name}' has ${String(value)} ${noun}; ` +
        `the budget is ${String(limit)}.`,
    )

const tooManyLines = overBudget("declaration-lines", "lines", 30)
const tooDeep = overBudget("decision-depth", "levels of nested decisions", 3)
const tooManyBranches = overBudget("branches", "counting branches", 8)
const tooManyBindings = overBudget("local-bindings", "local bindings", 8)

const inlineConfigIgnored =
  "'/* eslint-disable limits/line-width */' has no effect because you " +
  "have 'noInlineConfig' setting in your config."

interface Group {
  readonly mustFail: Readonly<Record<string, ReadonlyArray<string>>>
  readonly nearMiss: ReadonlyArray<string>
}

/** Each rule's fixtures: the exact reports of each must-fail file. */
const groups: Readonly<Record<string, Group>> = {
  "module length (max-lines)": {
    mustFail: {
      "src/module-251-lines.ts": [tooLong(251)],
      "test/module-251-lines.ts": [tooLong(251)],
    },
    nearMiss: ["src/module-250-lines.ts"],
  },
  "line width (limits/line-width)": {
    mustFail: {
      "src/width-81.ts": [2, 3, 4, 5, 6, 7, 8, 9].map(tooWide),
      "test/width-81.ts": [tooWide(2)],
      "src/no-inline-config.ts": [
        report(2, null, inlineConfigIgnored),
        tooWide(3),
      ],
    },
    nearMiss: ["src/width-80.ts"],
  },
  "declaration lines (limits/declaration-lines)": {
    mustFail: {
      "src/declaration-31-lines.ts": [tooManyLines(3, "thirtyOne", 31)],
    },
    nearMiss: ["src/declaration-30-lines.ts", "test/budgets-exempt.ts"],
  },
  "decision depth (limits/decision-depth)": {
    mustFail: {
      "src/depth-4.ts": [
        tooDeep(2, "nestedIfs", 4),
        tooDeep(16, "elseIfChain", 4),
        tooDeep(30, "ternaryChain", 4),
        tooDeep(34, "acrossCallback", 4),
      ],
    },
    nearMiss: ["src/depth-3.ts", "test/budgets-exempt.ts"],
  },
  "branches (limits/branches)": {
    mustFail: {
      "src/branches-9.ts": [
        tooManyBranches(5, "nineArms", 9),
        tooManyBranches(15, "tableWithCall", 9),
        tooManyBranches(38, "elseIfArms", 9),
      ],
    },
    nearMiss: ["src/branches-8.ts", "test/budgets-exempt.ts"],
  },
  "local bindings (limits/local-bindings)": {
    mustFail: {
      "src/bindings-9.ts": [
        tooManyBindings(3, "nineConsts", 9),
        tooManyBindings(17, "destructured", 9),
        tooManyBindings(30, "nested", 9),
      ],
    },
    nearMiss: ["src/bindings-8.ts", "test/budgets-exempt.ts"],
  },
}

/** Every fixture a group names. */
const namedIn = (group: Group): ReadonlyArray<string> => [
  ...Object.keys(group.mustFail),
  ...group.nearMiss,
]

const listed = [...new Set(Object.values(groups).flatMap(namedIn))].sort()

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }
const fixtureRoot = `${process.cwd()}/lint-fixtures/limits`

class LintFailed extends Error {}

type Linted = Readonly<Record<string, ReadonlyArray<string>>>

// The fixtures are linted once and shared, as in fixtures.test.ts.
class LintedLimits extends Context.Service<LintedLimits, Linted>()(
  "LintedLimits",
) {}

const reportsOf = (result: ESLint.LintResult): ReadonlyArray<string> =>
  result.messages.map((found) =>
    report(found.line, found.ruleId, found.message),
  )

const entryOf = (
  result: ESLint.LintResult,
): readonly [string, ReadonlyArray<string>] => [
  result.filePath.slice(fixtureRoot.length + 1),
  reportsOf(result),
]

const lintLimits = Effect.gen(function* () {
  const eslint = new ESLint({ cwd: fixtureRoot })
  const results = yield* Effect.tryPromise({
    try: () => eslint.lintFiles(["src/**/*.ts", "test/**/*.ts"]),
    catch: (cause) => new LintFailed("eslint did not run", { cause }),
  })
  return Object.fromEntries(results.map(entryOf))
})

const lintedLimits = Layer.effect(LintedLimits, lintLimits)

/** The reports of `file`, or a marker when it was not linted. */
const reportsIn = (linted: Linted, file: string): ReadonlyArray<string> =>
  linted[file] ?? [`${file}: not linted`]

/** Each must-fail file with its reports, beside what it must report. */
const mustFailOutcome = (linted: Linted, group: Group) =>
  Object.keys(group.mustFail).map((file) => ({
    file,
    reported: reportsIn(linted, file),
  }))

const mustFailWanted = (group: Group) =>
  Object.entries(group.mustFail).map(([file, reported]) => ({
    file,
    reported,
  }))

const nearMissOutcome = (linted: Linted, group: Group) =>
  group.nearMiss.map((file) => ({ file, reported: reportsIn(linted, file) }))

const nearMissWanted = (group: Group) =>
  group.nearMiss.map((file) => ({ file, reported: [] }))

/** The check that each must-fail fixture of `group` reports exactly. */
const mustFailCheck = (group: Group) =>
  Effect.gen(function* () {
    const linted = yield* LintedLimits
    expect(mustFailOutcome(linted, group)).toEqual(mustFailWanted(group))
  })

/** The check that each near-miss fixture of `group` reports nothing. */
const nearMissCheck = (group: Group) =>
  Effect.gen(function* () {
    const linted = yield* LintedLimits
    expect(nearMissOutcome(linted, group)).toEqual(nearMissWanted(group))
  })

layer(lintedLimits, { timeout: 120_000 })("size limits", (it) => {
  it.effect("every fixture is listed under a rule", () =>
    Effect.gen(function* () {
      const found = Object.keys(yield* LintedLimits).sort()
      expect(found).toEqual(listed)
    }),
  )

  Object.entries(groups).forEach(([name, group]) => {
    it.effect(`${name}: each must-fail fixture reports exactly`, () =>
      mustFailCheck(group),
    )
    it.effect(`${name}: each near-miss fixture passes`, () =>
      nearMissCheck(group),
    )
  })
})
