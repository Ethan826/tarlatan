// The lint fixtures' must-fail table for the entry files: the rules and
// messages each fixture under `src/facade` must raise, by line.
import { type Expected } from "./fixture-expectations.ts"
import { emptyArrayMessage } from "./fixture-identities.ts"

export const mustFailEntries: Record<string, ReadonlyArray<Expected>> = {
  "src/facade/other-entry.ts": [
    {
      ruleId: "no-restricted-syntax",
      message: "No await in core code.",
      line: 8,
    },
    { ruleId: "no-restricted-syntax", message: "running them", line: 8 },
    {
      ruleId: "no-restricted-syntax",
      message: emptyArrayMessage,
      line: 8,
      severity: 2,
    },
  ],
  "src/facade/main.ts": [
    { ruleId: "no-restricted-syntax", message: "runs one Effect", line: 8 },
    { ruleId: "no-restricted-syntax", message: "running them", line: 9 },
    {
      ruleId: "no-restricted-syntax",
      message: "only as the awaited callee",
      line: 10,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No await in core code.",
      line: 11,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No Promise in core code.",
      line: 11,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No async function in core code.",
      line: 12,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "only as the awaited callee",
      line: 12,
    },
  ],
  "src/facade/tl-test.ts": [
    { ruleId: "no-restricted-syntax", message: "runs one Effect", line: 9 },
    { ruleId: "no-restricted-syntax", message: "running them", line: 10 },
    {
      ruleId: "no-restricted-syntax",
      message: "only as the awaited callee",
      line: 11,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No await in core code.",
      line: 12,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No Promise in core code.",
      line: 12,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "No async function in core code.",
      line: 13,
    },
    {
      ruleId: "no-restricted-syntax",
      message: "only as the awaited callee",
      line: 13,
    },
  ],
}
