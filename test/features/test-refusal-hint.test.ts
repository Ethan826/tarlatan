// Dogfood-32 ruling 3, the hint apart from the CLI: for a
// `no-pattern-match` refusal, one line naming every pattern of the
// selected command, in its order, and no other command's; for every other
// reason, and for a name no command has, none. Each pattern is shown as
// configured, non-ASCII included, escaped only to stay one line (F2 of
// review mxg5wfhv-semdxg). Counterexamples: a hint on every refusal;
// another command's patterns; two patterns printed alike.
//
// New behavior, no base stub: the module is new, so each case fails at
// its import there.
import { describe, expect, it } from "@effect/vitest"
import { Option, Record } from "effect"
import {
  TestArgumentForms,
  type TestCommandSpec,
  TestRefusalReasons,
  TestRefused,
} from "../../src/domain/test-runs.ts"
import { refusalHint } from "../../src/features/test-refusal-hint.ts"

/** A command named `name` with `files`. */
const command = (
  name: string,
  files: ReadonlyArray<string>,
): TestCommandSpec => ({
  name,
  command: ["go", "test"],
  files,
  env: {},
  timeLimitSeconds: 60,
  maxFiles: 5,
  passAs: TestArgumentForms.Files,
})

const specs = [
  command("unit", ["test/**/*.test.ts"]),
  command("go", ["internal/**/*_test.go", "app/**/*_test.go"]),
]

/** A refusal for `reason` about `argument`. */
const refusal = (reason: TestRefused["reason"], argument = "x/y") =>
  new TestRefused({ reason, argument })

describe("refusalHint", () => {
  it("names every pattern of the selected command, in order", () => {
    expect(
      refusalHint(specs, "go", refusal(TestRefusalReasons.NoPatternMatch)),
    ).toEqual(
      Option.some(
        "tl-test go: a file must be a path in the worktree matching one " +
          "of: internal/**/*_test.go, app/**/*_test.go",
      ),
    )
  })

  it("names no other command's patterns", () => {
    const hint = refusalHint(
      specs,
      "unit",
      refusal(TestRefusalReasons.NoPatternMatch),
    )
    expect(Option.getOrElse(hint, () => "")).toContain("test/**/*.test.ts")
    expect(Option.getOrElse(hint, () => "")).not.toContain("_test.go")
  })

  it.each(
    Record.values(TestRefusalReasons).filter(
      (reason) => reason !== TestRefusalReasons.NoPatternMatch,
    ),
  )("gives none for %s", (reason) => {
    expect(refusalHint(specs, "go", refusal(reason))).toEqual(Option.none())
  })

  it("shows non-ASCII patterns as configured, so two never print alike", () => {
    const accented = [
      command("acute", ["t/[aé].test.mjs"]),
      command("grave", ["t/[aè].test.mjs"]),
    ]
    const noMatch = refusal(TestRefusalReasons.NoPatternMatch)
    expect(refusalHint(accented, "acute", noMatch)).toEqual(
      Option.some(
        "tl-test acute: a file must be a path in the worktree matching " +
          "one of: t/[aé].test.mjs",
      ),
    )
    expect(
      Option.getOrElse(refusalHint(accented, "grave", noMatch), () => ""),
    ).toContain("t/[aè].test.mjs")
  })

  it("escapes a line break in a pattern and keeps one line", () => {
    const broken = [command("odd", ["t/a\nb.test.mjs", "t/\\*.mjs"])]
    expect(
      refusalHint(broken, "odd", refusal(TestRefusalReasons.NoPatternMatch)),
    ).toEqual(
      Option.some(
        "tl-test odd: a file must be a path in the worktree matching " +
          "one of: t/a\\u{a}b.test.mjs, t/\\\\*.mjs",
      ),
    )
  })

  it("gives none for a name no command has", () => {
    expect(
      refusalHint(specs, "e2e", refusal(TestRefusalReasons.NoPatternMatch)),
    ).toEqual(Option.none())
  })
})
