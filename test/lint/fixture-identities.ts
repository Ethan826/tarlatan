import type { Expected } from "./fixture-expectations.ts"

const report = (line: number, message: string): Expected => ({
  ruleId: "no-restricted-syntax",
  severity: 2,
  line,
  message,
})

export const seedMessage =
  "Use the reducer's combineAll (such as Number.ReducerSum or " +
  "Number.ReducerMax), or a named seed fixed by the domain."

export const emptyArrayMessage =
  "Use Arr.empty() (the Array module or its configured alias)."

export const mustFailIdentities: Record<string, ReadonlyArray<Expected>> = {
  "src/runtime/identity-string.ts": [
    report(1, "Use String.empty."),
    report(2, "Use String.empty."),
  ],
  "src/runtime/identity-branch.ts": [
    report(1, "Use Boolean.match with String.empty."),
  ],
  "src/runtime/identity-join.ts": [
    report(3, "Use String.ReducerConcat.combineAll."),
  ],
  "src/runtime/identity-seed.ts": [report(4, seedMessage)],
  "src/runtime/identity-comparison.ts": [
    report(1, "Use String.isEmpty or String.isNonEmpty."),
  ],
  "src/runtime/identity-fallback.ts": [
    report(1, "Use an Option, or String.empty."),
  ],
  "src/runtime/identity-array.ts": [
    report(1, emptyArrayMessage),
    report(3, emptyArrayMessage),
    report(6, emptyArrayMessage),
    report(7, emptyArrayMessage),
    report(8, emptyArrayMessage),
  ],
  "src/runtime/identity-array-seed.ts": [
    report(6, seedMessage),
    report(7, seedMessage),
    report(8, seedMessage),
  ],
}
