// The lint fixtures' must-fail table for style rules: magic numbers, nested
// callbacks, JSON, async, `Schema.decode`, layer imports, `Schema.Literal`,
// bare closed-vocabulary names and running Effects in tests, by fixture.
import {
  type Expected,
  bareName,
  nameLine,
  closedNames,
  fixtureLine,
} from "./fixture-expectations.ts"

export const mustFailStyle: Record<string, ReadonlyArray<Expected>> = {
  "src/domain/magic-numbers.ts": [
    {
      ruleId: "@typescript-eslint/no-magic-numbers",
      message: "No magic number: 3",
    },
    {
      ruleId: "@typescript-eslint/no-magic-numbers",
      message: "No magic number: 10",
    },
    {
      ruleId: "@typescript-eslint/no-magic-numbers",
      message: "No magic number: 60_000",
    },
  ],
  "src/domain/nested-callbacks.ts": [
    {
      ruleId: "max-nested-callbacks",
      message: "Too many nested callbacks (4)",
    },
  ],
  "src/domain/parse.ts": [{ ruleId: "no-restricted-syntax", message: "JSON" }],
  "src/features/async.ts": [
    { ruleId: "no-restricted-syntax", message: "async" },
    { ruleId: "no-restricted-syntax", message: "await" },
    { ruleId: "no-restricted-syntax", message: "Promise" },
  ],
  "src/features/schema-decode.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.decode" },
  ],
  "src/features/schema-sync.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.decode" },
  ],
  "src/features/run.ts": [
    { ruleId: "no-restricted-syntax", message: "running them" },
  ],
  "src/features/function-style.ts": [{ ruleId: "func-style" }],
  "src/domain/import-up.ts": [
    {
      ruleId: "no-restricted-imports",
      message: "domain may import only nothing",
    },
  ],
  "src/domain/import-node.ts": [
    { ruleId: "no-restricted-imports", message: "effect and nothing else" },
  ],
  "src/features/import-format.ts": [
    {
      ruleId: "no-restricted-imports",
      message: "features may import only domain",
    },
  ],
  "src/format/import-features.ts": [
    {
      ruleId: "no-restricted-imports",
      message: "format may import only domain",
    },
  ],
  "src/runtime/import-format.ts": [
    {
      ruleId: "no-restricted-imports",
      message: "runtime may import only domain",
    },
  ],
  "src/facade/import-runtime.ts": [
    { ruleId: "no-restricted-imports", message: "facade may import only" },
  ],
  "src/domain/literals-record-values.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.Enum" },
  ],
  "src/domain/literals-inline-array.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.Literals" },
  ],
  "src/format/literal-inline.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.Literal takes" },
  ],
  "src/features/bare-names.ts": [
    ...closedNames.map((name) => bareName(nameLine(name))),
    bareName(fixtureLine("export type Reviewer")),
  ],
  "test/bare-names.ts": [
    { ruleId: "no-restricted-syntax", message: "closed vocabulary" },
  ],
  "test/cast.ts": [{ ruleId: "@typescript-eslint/consistent-type-assertions" }],
  "test/schema-decode.ts": [
    { ruleId: "no-restricted-syntax", message: "Schema.decode" },
  ],
  "test/run-sync.ts": [
    { ruleId: "no-restricted-syntax", message: "running them" },
  ],
  "test/runtime/fixtures/other-child.ts": [
    { ruleId: "no-restricted-syntax", message: "running them" },
  ],
  "test/runtime/fixtures/hold-lock.ts": [
    { ruleId: "no-restricted-syntax", message: "running them" },
  ],
}
