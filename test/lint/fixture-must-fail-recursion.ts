// The lint fixtures' must-fail table for the recursion rule (dogfood-49b2,
// task ruling 5): each fixture under `src/runtime/recursion-*.ts` must raise
// `rigor/no-unbounded-recursion` as an error (severity 2, stated, since a
// manifest entry without a severity would accept a warning) with an
// `unapproved-scc` diagnostic on the component's first member.
// `src/runtime/recursion-ok.ts`, the same shapes written with combinators,
// is a clean control in fixtures.test.ts.
import { type Expected } from "./fixture-expectations.ts"

/** The report the rule gives for a cyclic component with no approval. */
export const unapprovedRecursion = (line: number): Expected => ({
  ruleId: "rigor/no-unbounded-recursion",
  message: '"category":"unapproved-scc"',
  line,
  severity: 2,
})

export const mustFailRecursion: Record<string, ReadonlyArray<Expected>> = {
  "src/runtime/recursion-self.ts": [unapprovedRecursion(2)],
  "src/runtime/recursion-mutual.ts": [unapprovedRecursion(2)],
  "src/runtime/recursion-tail.ts": [unapprovedRecursion(4)],
  "src/runtime/recursion-callback.ts": [unapprovedRecursion(8)],
  "src/runtime/recursion-effect.ts": [unapprovedRecursion(5)],
}
