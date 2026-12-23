// The lint fixtures' must-fail table for restricted syntax: the native array,
// string, object, Set and Map members, comparisons with null or undefined,
// `??`, `?.`, casts, throw, try, loops, `let` and mutation, by fixture.
import { type Expected, restricted } from "./fixture-expectations.ts"
import { emptyArrayMessage, seedMessage } from "./fixture-identities.ts"

export const mustFailSyntax: Record<string, ReadonlyArray<Expected>> = {
  "src/domain/native-array-iterate.ts": [
    ...restricted([
      "map",
      "filter",
      "some",
      "every",
      "find",
      "findIndex",
      "findLast",
      "findLastIndex",
      "reduce",
      "reduceRight",
      "flatMap",
      "flat",
      "forEach",
    ]),
    {
      ruleId: "no-restricted-syntax",
      line: 18,
      message: seedMessage,
      severity: 2,
    },
    {
      ruleId: "no-restricted-syntax",
      line: 19,
      message: seedMessage,
      severity: 2,
    },
  ],
  "src/features/native-array-access.ts": restricted([
    "includes",
    "indexOf",
    "lastIndexOf",
    "slice",
    "concat",
    "join",
    "sort",
    "toSorted",
    "reverse",
    "toReversed",
    "at",
    "fill",
    "splice",
    "toSpliced",
  ]),
  "src/format/native-string.ts": restricted([
    "split",
    "trim",
    "trimStart",
    "trimEnd",
    "toLowerCase",
    "toUpperCase",
    "startsWith",
    "endsWith",
    "replace",
    "replaceAll",
    "padStart",
    "padEnd",
    "substring",
    "charAt",
    "repeat",
    "localeCompare",
    "normalize",
  ]),
  "src/domain/native-object.ts": [
    { ruleId: "no-restricted-properties", message: "'Object.keys'" },
    { ruleId: "no-restricted-properties", message: "'Object.entries'" },
  ],
  "src/domain/native-evasions.ts": [
    ...restricted(["map", "filter"]),
    {
      ruleId: "no-restricted-syntax",
      message: emptyArrayMessage,
      line: 5,
      severity: 2,
    },
  ],
  "src/domain/native-set.ts": [
    { ruleId: "no-restricted-syntax", message: "Native Set and Map" },
  ],
  "src/domain/eq-undefined.ts": [
    { ruleId: "no-restricted-syntax", message: "Comparing with undefined" },
  ],
  "src/domain/ne-undefined.ts": [
    { ruleId: "no-restricted-syntax", message: "Comparing with undefined" },
  ],
  "src/domain/eq-null.ts": [
    { ruleId: "no-restricted-syntax", message: "Comparing with null" },
  ],
  "src/domain/ne-null.ts": [
    { ruleId: "no-restricted-syntax", message: "Comparing with null" },
  ],
  "src/domain/loose-null.ts": [
    { ruleId: "no-restricted-syntax", message: "Comparing with null" },
  ],
  "src/domain/typeof-undefined.ts": [
    { ruleId: "no-restricted-syntax", message: "typeof comparisons" },
  ],
  "src/domain/nullish-coalesce.ts": [
    { ruleId: "no-restricted-syntax", message: "?? on a nullable" },
  ],
  "src/features/optional-chain.ts": [
    { ruleId: "no-restricted-syntax", message: "Optional chaining" },
  ],
  "src/domain/cast.ts": [
    { ruleId: "@typescript-eslint/consistent-type-assertions" },
  ],
  "src/domain/nonnull.ts": [
    { ruleId: "@typescript-eslint/no-non-null-assertion" },
  ],
  "src/domain/throw.ts": [
    { ruleId: "functional/no-throw-statements" },
    { ruleId: "no-restricted-syntax", message: "throw" },
  ],
  "src/domain/try.ts": [
    { ruleId: "no-restricted-syntax", message: "try/catch" },
  ],
  "src/domain/loop.ts": [
    { ruleId: "functional/no-loop-statements" },
    { ruleId: "no-restricted-syntax", message: "for...of" },
  ],
  "src/domain/while.ts": [{ ruleId: "functional/no-loop-statements" }],
  "src/domain/let.ts": [{ ruleId: "functional/no-let" }],
  "src/domain/mutate-class.ts": [
    { ruleId: "functional/immutable-data" },
    {
      ruleId: "no-restricted-syntax",
      message: emptyArrayMessage,
      line: 2,
      severity: 2,
    },
  ],
  "src/domain/mutate.ts": [{ ruleId: "functional/immutable-data" }],
}
