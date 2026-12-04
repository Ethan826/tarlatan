// Size limits for tarlatan (skill readable-functional-code, rules 6 and 7,
// and typescript.md, "Budgets, file length and line width"; adopted by
// AGENTS.md). Kept apart from eslint.rules.js, and run by
// eslint.limits.config.js (`bun run limits`), until the tree passes them;
// then they move into the main configuration.
//
// Rule 7, file length: the built-in `max-lines` at 250 with blank lines and
// comments counted. It counts `sourceCode.lines` (split at every
// ECMAScript line terminator: LF, CRLF, CR, U+2028, U+2029) and drops the
// empty string after a final line break, so a file of 250 lines ending in
// a newline passes and a 251st line fails.
//
// Rule 7, line width (`limits/line-width`): each line of `sourceCode.lines`
// may hold at most 80 Unicode code points, counted with the string
// iterator, so `é`, `∷` and an astral character such as `𝑥` are one
// each. Comments, strings, template literals and regular expressions count
// like code. A tab is one code point.
//
// Rule 6, budgets per top-level declaration: a top-level declaration is
// each statement directly under Program, whatever its kind (imports and
// expression statements included). Measures, each its own rule:
// - `limits/declaration-lines`: last line of the statement's last token
//   minus the line of its first token, plus one. Leading comments sit
//   outside the node's range and do not count; comments inside do.
// - `limits/decision-depth`: if statements, switch statements, conditional
//   expressions and conditional types are decisions. A decision's depth is
//   one plus the number of decisions it sits anywhere inside (test, arm or
//   case, through nested functions too). `else if` and a ternary in the
//   alternate of another nest, so a chain of four is depth 4.
// - `limits/branches`: the arms of each decision that do something: an if
//   statement's consequent and its else (an `else if` counts as an else,
//   and its own arms count again), each switch case, both arms of a
//   conditional expression or type. An arm does nothing, and so does not
//   count, when it is empty, a bare identifier or literal, a single
//   `return` of one or an expression statement of one (a block holding one
//   such statement too). For a type arm: a bare type name, a literal type
//   or a keyword type.
// - `limits/local-bindings`: the names bound inside the declaration below
//   its own top-level names: each identifier a variable declarator's
//   pattern binds (so `const { a, b } = x` is two), plus each nested
//   function or class declaration. Parameters, class members and type
//   declarations do not count.
//
// Blind spots: `&&`, `||`, `??`, loops, try and optional chaining are not
// decisions here (the skill's list is if, switch and conditionals);
// parameters and destructured parameters are not bindings; a long chain of
// calls in one declaration is limited only by its lines; the width is in
// code points, so a wide character (CJK, most emoji) or a combining
// sequence is counted as the number of its code points, not of the
// columns a terminal gives it. No rule here may be switched off by a
// comment; AGENTS.md forbids lint-disable comments.
import tseslint from "typescript-eslint"
import { measure, nameOf } from "./eslint.limits.measures.js"

const maxModuleLines = 250
const maxLineWidth = 80
const maxDeclarationLines = 30
const maxDecisionDepth = 3
const maxBranches = 8
const maxLocalBindings = 8

/** Each budget: its limit and how its message names the measure. */
const budgets = {
  "declaration-lines": { limit: maxDeclarationLines, noun: "lines" },
  "decision-depth": {
    limit: maxDecisionDepth,
    noun: "levels of nested decisions",
  },
  branches: { limit: maxBranches, noun: "counting branches" },
  "local-bindings": { limit: maxLocalBindings, noun: "local bindings" },
}

const budgetRule = (measureName) => {
  const { limit, noun } = budgets[measureName]
  return {
    meta: {
      type: "suggestion",
      docs: {
        description:
          `At most ${String(limit)} ${noun} ` + `per top-level declaration.`,
      },
      schema: [],
    },
    create: (context) => ({
      Program: (program) =>
        program.body
          .map((statement) => ({
            statement,
            value: measure(context.sourceCode.visitorKeys, statement)[
              measureName
            ],
          }))
          .filter(({ value }) => value > limit)
          .forEach(({ statement, value }) =>
            context.report({
              loc: statement.loc.start,
              message:
                `Top-level declaration ${nameOf(statement)} ` +
                `has ${String(value)} ${noun}; ` +
                `the budget is ${String(limit)}.`,
            }),
          ),
    }),
  }
}

/** The number of Unicode code points in `text`. */
const codePoints = (text) => [...text].length

const lineWidth = {
  meta: {
    type: "suggestion",
    docs: {
      description: `At most ${String(maxLineWidth)} characters per line.`,
    },
    schema: [],
  },
  create: (context) => ({
    Program: () =>
      context.sourceCode.lines
        .map((text, index) => ({ line: index + 1, width: codePoints(text) }))
        .filter(({ width }) => width > maxLineWidth)
        .forEach(({ line, width }) =>
          context.report({
            loc: { line, column: 0 },
            message:
              `Line has ${String(width)} characters; ` +
              `the limit is ${String(maxLineWidth)}.`,
          }),
        ),
  }),
}

export const limitsPlugin = {
  meta: { name: "tarlatan-limits" },
  rules: {
    "line-width": lineWidth,
    "declaration-lines": budgetRule("declaration-lines"),
    "decision-depth": budgetRule("decision-depth"),
    branches: budgetRule("branches"),
    "local-bindings": budgetRule("local-bindings"),
  },
}

/**
 * The limits configuration, as a factory so the fixtures under
 * lint-fixtures/limits/ run the same rules. File length and width apply to
 * src/, test/ and the tooling (the root lint configurations, the fixture
 * configurations and docs/diagrams), since rule 7 says tests and tooling
 * count too; the budgets to src/ only (SKILL.md exempts test modules).
 * The rules read syntax alone, so no type information is loaded.
 */
export const buildLimitsConfig = () => [
  { ignores: [".claude/**", "site/**", "node_modules/**"] },
  {
    files: [
      "src/**/*.ts",
      "test/**/*.ts",
      "docs/**/*.ts",
      "*.js",
      "lint-fixtures/**/eslint.config.js",
    ],
    languageOptions: { parser: tseslint.parser },
    linterOptions: { noInlineConfig: true },
    plugins: { limits: limitsPlugin },
    rules: {
      "max-lines": [
        "error",
        { max: maxModuleLines, skipBlankLines: false, skipComments: false },
      ],
      "limits/line-width": "error",
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "limits/declaration-lines": "error",
      "limits/decision-depth": "error",
      "limits/branches": "error",
      "limits/local-bindings": "error",
    },
  },
]
