// Dogfood-32 ruling 1: a `testCommands` entry's optional `example`, one
// argument that passes `tl-test`'s own argument check for that command
// (`testFileRefusal`: not a flag, a plain path, a match of one of the
// command's own patterns). Absent, the decoded command has no `example`
// key and decodes as before; matching the command's second pattern, it
// decodes. One that matches none of its command's patterns, starts with
// `-`, is not a plain path, is empty or is not a string refuses the file
// with `ConfigUndecodable` naming `testCommands[i].example` and the
// reason, at its own index. The example is not part of the target
// binding. Counterexamples: an example checked against another command's
// patterns, or against the first pattern only; any string accepted.
//
// New behavior, no base stub: at the base the decoder refuses `example` as
// an unknown key, so each refusal fails at its `toContain` on the field's
// name and the accepting cases fail at `Result.isSuccess`.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import { encodeTargetBinding } from "../../src/format/target-binding.ts"
import {
  ConfigUndecodable,
  decodeTarlatanConfig,
} from "../../src/format/tarlatan-config.ts"
import { targetOf } from "../../src/program/production-target.ts"
import { decodedCommands, entry, pins } from "./test-commands-fixtures.ts"

/** Patterns of a Go repository: test files under two roots. */
const goPatterns = ["internal/**/*_test.go", "app/**/*_test.go"]

/** A Go command whose example is `example`. */
const goCommand = (example: unknown) =>
  entry({ name: "go", command: ["go", "test"], files: goPatterns, example })

/** The reason a list is refused for, or `decoded`. */
const reasonOf = (testCommands: unknown): string =>
  Result.match(decodedCommands(testCommands), {
    onSuccess: () => "decoded",
    onFailure: (failure) => failure.reason,
  })

/** Whether a list is refused with a `ConfigUndecodable`. */
const refusedWithConfigUndecodable = (testCommands: unknown): boolean =>
  Result.match(decodedCommands(testCommands), {
    onSuccess: () => false,
    onFailure: (failure) => Schema.is(ConfigUndecodable)(failure),
  })

/** A configuration file holding `testCommands`. */
const configText = (testCommands: unknown) =>
  JSON.stringify({
    projectId: "tarlatan",
    stateDir: "/state",
    ownerCheckout: "/owner",
    supervisor: { path: "/state/worktree", name: "assisted" },
    attributeAllowance: { rootLines: [] },
    pins,
    testCommands,
  })

/** A canonical layout for the binding, fixed for both configurations. */
const canonical = {
  ownerCheckout: "/owner",
  supervisor: "/state/worktree",
  ledgerDir: "/state",
  stateDir: "/state",
}

/** The binding's text for the configuration holding `testCommands`. */
const bindingText = (testCommands: unknown) =>
  Result.map(decodeTarlatanConfig(configText(testCommands)), (config) =>
    encodeTargetBinding(targetOf(config, canonical)),
  )

describe("a test command's example (dogfood-32 ruling 1)", () => {
  it("is absent from a command configured without one", () => {
    const decoded = decodedCommands([entry()])
    expect(Result.isSuccess(decoded)).toBe(true)
    const [command] = Result.getOrElse(decoded, () => [])
    expect(command === undefined ? [] : Object.keys(command)).toEqual([
      "name",
      "command",
      "files",
      "env",
      "timeLimitSeconds",
      "maxFiles",
      "passAs",
      "writablePaths",
    ])
  })

  it("decodes an example that matches the command's second pattern", () => {
    const example = "app/services/identity/ssn/ssn_test.go"
    const decoded = decodedCommands([goCommand(example)])
    expect(Result.isSuccess(decoded)).toBe(true)
    const [command] = Result.getOrElse(decoded, () => [])
    expect(command?.example).toBe(example)
    expect(command?.files).toEqual(goPatterns)
  })

  it.each([
    [
      "matches none of the patterns",
      "cmd/main_test.go",
      TestRefusalReasons.NoPatternMatch,
    ],
    ["starts with -", "-run=TestSSN", TestRefusalReasons.LeadingDash],
    [
      "is not a plain path",
      "app//ssn/ssn_test.go",
      TestRefusalReasons.NotPlainPath,
    ],
    [
      "is a Go import path",
      "github.com/acme/app/services/identity/ssn",
      TestRefusalReasons.NoPatternMatch,
    ],
  ] as const)("refuses one that %s, naming the reason", (_, example, why) => {
    const reason = reasonOf([goCommand(example)])
    expect(reason).toContain("testCommands[0].example")
    expect(reason).toContain(why)
    expect(reason).toContain(JSON.stringify(example))
    expect(refusedWithConfigUndecodable([goCommand(example)])).toBe(true)
  })

  it("names each tl-test reason as the closed vocabulary spells it", () => {
    expect(reasonOf([goCommand("cmd/main_test.go")])).toContain(
      TestRefusalReasons.NoPatternMatch,
    )
    expect(reasonOf([goCommand("-x")])).toContain(
      TestRefusalReasons.LeadingDash,
    )
    expect(reasonOf([goCommand("./app/a_test.go")])).toContain(
      TestRefusalReasons.NotPlainPath,
    )
  })

  it("refuses an empty example", () => {
    const reason = reasonOf([goCommand("")])
    expect(reason).toContain("testCommands[0].example")
    expect(reason).toContain("empty")
    expect(refusedWithConfigUndecodable([goCommand("")])).toBe(true)
  })

  it.each([[3], [null], [["app/a_test.go"]], [{ path: "app/a_test.go" }]])(
    "refuses a non-string example %j",
    (example) => {
      const reason = reasonOf([goCommand(example)])
      expect(reason).toContain("testCommands[0].example")
      expect(reason).toContain("expected a string")
      expect(refusedWithConfigUndecodable([goCommand(example)])).toBe(true)
    },
  )

  it(
    "checks command 1's example against command 1's patterns, naming " +
      "index 1",
    () => {
      const unit = entry({ example: "test/a.test.ts" })
      const go = goCommand("test/a.test.ts")
      const reason = reasonOf([unit, go])
      expect(reason).toContain("testCommands[1].example")
      expect(reason).not.toContain("testCommands[0]")
      expect(reason).toContain(TestRefusalReasons.NoPatternMatch)
      const accepted = decodedCommands([unit, goCommand("app/a_test.go")])
      expect(Result.isSuccess(accepted)).toBe(true)
    },
  )

  it("leaves the target binding's bytes unchanged", () => {
    const without = bindingText([goCommand(undefined)])
    const withExample = bindingText([goCommand("app/a_test.go")])
    expect(Result.isSuccess(without)).toBe(true)
    expect(withExample).toEqual(without)
  })
})
