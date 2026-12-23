// House-rule lint configuration for tarlatan.
//
// Provenance: adapted from the owner's lsatchapelhill project
// (eslint-fp-rules.js and apps/api/eslint.config.js): the loop, throw, try,
// async, Promise, array[0], .push, .length, instanceof and JSON selectors, the
// eslint-plugin-functional rules (no-loop-statements, no-throw-statements,
// immutable-data), the typescript-eslint strictTypeChecked and
// stylisticTypeChecked presets, generic array types, and the layer-import
// rule (there import/no-restricted-paths, here the core no-restricted-imports,
// so no import plugin is installed). Left out: React, tenant, Stripe, jsdoc,
// tsdoc, import sorting, prettier, quote and semicolon style.
// Added from the effect-v4 and readable-functional-code skills: the Schema
// sync and decode bans, Effect.run*, Effect.promise, _tag reads, casts,
// non-null assertions, arrow-function style, no let.
//
// Added after an idiom audit (2026-11-14): in core layers (src/domain,
// src/features, src/format) native array, string and Object methods and
// null or undefined comparisons are banned, because the effect-v4 skill
// replaces them with the Array, String, Record and Option modules. The
// method ban uses core no-restricted-properties with `allowObjects`; it is
// name-based, not type-aware (neither typescript-eslint nor
// eslint-plugin-functional has a rule keyed on the receiver's type). Blind
// spots: a receiver whose name is an Effect module name (a local `Option`
// or `Arr` holding a plain array) escapes; an Effect module imported under
// an alias not listed in effectModules is flagged (a false positive, so
// add the alias here); a method reached without naming it (`Reflect.apply`,
// a helper outside core) escapes; methods not in the lists below escape.
// The comparison ban matches the literal `null`, the identifier
// `undefined` and `typeof x === "undefined"`; a comparison against a
// variable that holds undefined escapes.
//
// Added for closed vocabularies (AGENTS.md, "Closed vocabularies"): (1)
// Schema.Literals / Schema.Literal in src/ may not take inline literals;
// Schema.Literals may not use Record.values. Define vocabularies with
// Schema.Enum. (2) The strings of the
// vocabularies in `closedNames` may not appear as string literals in src/
// or test/ outside their canonical modules. Blind spots: (1) matches the
// callee spelled `Schema.` or `S.` only (a destructured `Literals(...)`
// or another alias escapes), covers Literal elements of a direct array
// argument but not literals built elsewhere and passed in by call or
// spread of a call, and does not cover Schema.TaggedStruct, TaggedClass,
// tag or Enum; (2) matches string Literal nodes (including in type
// position) but not identifier keys (`{ claude: 1 }`), template literals,
// or strings assembled at run time, and covers only the names listed.
//
// Exported as a factory so the gate-integrity fixtures (lint-fixtures/) run
// the same rules under their own tsconfig. No rule here may be switched off
// by a comment (AGENTS.md); see the block after the **/*.ts one.
import js from "@eslint/js"
import functional from "eslint-plugin-functional"
import { defineConfig } from "eslint/config"
import tseslint from "typescript-eslint"
import { noRestrictedSyntax } from "./eslint.rules.message.js"
import {
  emptyArrayIdentity,
  stringAndSeedIdentities,
} from "./eslint.rules.identities.js"
import {
  asynchrony,
  asynchronyExceptAwait,
  collections,
  failures,
  loops,
  nativeCollections,
  nullish,
  parsing,
} from "./eslint.rules.syntax.js"
import {
  effectBans,
  effectBansExcept,
  throwingImports,
} from "./eslint.rules.effect.js"
import {
  bareNames,
  canonicalModules,
  literalSchemas,
} from "./eslint.rules.vocabularies.js"
import { nativeMethods } from "./eslint.rules.native.js"
import {
  cliEntrypoint,
  entryRunRules,
  lockChildEntrypoint,
} from "./eslint.rules.entrypoints.js"
import { importRule, layers } from "./eslint.rules.layers.js"

// Re-exported: test/docs/readmes.test.ts and test/docs/onion.test.ts read
// the layer table from here.
export { layers, mayImport } from "./eslint.rules.layers.js"
/**
 * The syntax groups core code keeps, with a given asynchrony group and set
 * of effect bans.
 */
const coreGroupsWith = (asynchronyGroup, bans) => [
  loops,
  collections,
  failures,
  asynchronyGroup,
  bans,
  parsing,
  literalSchemas,
  stringAndSeedIdentities,
  [emptyArrayIdentity],
]
const coreGroups = [...coreGroupsWith(asynchrony, effectBans), bareNames]
/** The syntax groups tests keep, with a given set of effect bans. */
const testGroupsWith = (bans) => [failures, asynchrony, bans, bareNames]
const testGroups = testGroupsWith(effectBans)
const immutableData = ["error", { ignoreClasses: "fieldsOnly" }]
const allSuppressions = [
  "error",
  { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
]

export const buildConfig = ({ tsconfigRootDir, ignores = [] }) =>
  defineConfig([
    { ignores: ["node_modules/**", "dist/**", ...ignores] },
    {
      files: ["**/*.ts"],
      extends: [
        js.configs.recommended,
        ...tseslint.configs.strictTypeChecked,
        ...tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        parserOptions: { project: ["./tsconfig.json"], tsconfigRootDir },
      },
      plugins: { functional },
      rules: {
        "@typescript-eslint/consistent-type-assertions": [
          "error",
          { assertionStyle: "never" },
        ],
        "@typescript-eslint/no-non-null-assertion": "error",
        "@typescript-eslint/array-type": [
          "error",
          { default: "generic", readonly: "generic" },
        ],
        "func-style": ["error", "expression"],
        "prefer-arrow-callback": "error",
        "no-restricted-syntax": noRestrictedSyntax(...coreGroups),
        "functional/no-loop-statements": "error",
        "functional/no-throw-statements": "error",
        "functional/no-let": "error",
        "functional/immutable-data": immutableData,
        // readable-functional-code: nesting depth at most 3. Counts function
        // expressions passed as call arguments only; nested blocks, ternaries
        // and callbacks reached through a named helper escape.
        "max-nested-callbacks": ["error", 3],
      },
    },
    {
      // Every file linted, .ts or .js (dogfood-39): no inline directive and no
      // @ts-* comment. After **/*.ts, so strictTypeChecked's default loses.
      linterOptions: { noInlineConfig: true },
      plugins: { "@typescript-eslint": tseslint.plugin },
      rules: { "@typescript-eslint/ban-ts-comment": allSuppressions },
    },
    {
      // Numbers other than 0 and 1 are named constants, and durations are
      // Effect Durations (effect-v4, "Durations and named numbers"). A literal
      // may stand only as the whole initializer of a `const`, so
      // `Duration.minutes(10)` is flagged and `const freshnessMinutes = 10` is
      // the place for it. detectObjects checks object property values, such
      // as a default policy's fields. test/ is out of scope: a test's numbers
      // are example data read beside the assertion they feed, and naming
      // each would move the example away from what it shows. Blind spots: a
      // number built from a string (`Number("10")`) or read from data escapes;
      // so does a named const whose name says nothing.
      files: ["src/**/*.ts"],
      rules: {
        "@typescript-eslint/no-magic-numbers": [
          "error",
          {
            ignore: [0, 1],
            detectObjects: true,
            enforceConst: true,
            ignoreEnums: false,
            ignoreNumericLiteralTypes: false,
            ignoreReadonlyClassProperties: false,
            ignoreTypeIndexes: false,
          },
        ],
      },
    },
    ...layers.map((layer) => ({
      files: [`src/${layer}/**/*.ts`],
      rules: { "no-restricted-imports": importRule(layer) },
    })),
    {
      // Core layers also ban native collection and string methods and
      // null or undefined checks (effect-v4, "Reach for the combinator").
      files: [
        "src/domain/**/*.ts",
        "src/features/**/*.ts",
        "src/format/**/*.ts",
      ],
      rules: {
        "no-restricted-syntax": noRestrictedSyntax(
          ...coreGroups,
          nullish,
          nativeCollections,
        ),
        "no-restricted-properties": ["error", ...nativeMethods],
      },
    },
    {
      // The canonical modules may spell the names, once.
      files: canonicalModules,
      rules: {
        "no-restricted-syntax": noRestrictedSyntax(
          ...coreGroupsWith(asynchrony, effectBans),
          nullish,
          nativeCollections,
        ),
      },
    },
    {
      // Tests relax the loop, mutation and parsing rules, and the core-only
      // native-method and null-check bans, and nothing else.
      files: ["test/**/*.ts"],
      rules: {
        "no-restricted-syntax": noRestrictedSyntax(...testGroups),
        "no-restricted-imports": ["error", { paths: [throwingImports] }],
        "functional/no-loop-statements": "off",
        "functional/no-let": "off",
        "functional/immutable-data": "off",
      },
    },
    {
      files: [lockChildEntrypoint.file],
      rules: {
        "no-restricted-syntax": noRestrictedSyntax(
          ...testGroupsWith(effectBansExcept(lockChildEntrypoint.permitted)),
        ),
      },
    },
    {
      files: cliEntrypoint.files,
      rules: {
        "no-restricted-syntax": noRestrictedSyntax(
          ...coreGroupsWith(
            asynchronyExceptAwait,
            effectBansExcept(cliEntrypoint.permitted),
          ),
          bareNames,
          entryRunRules,
        ),
      },
    },
  ])
