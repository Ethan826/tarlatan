// The configuration's `checks` block (dogfood-26 ruling 1): absent, none;
// with or without `setup`; `stopOnFailure` absent (false), false and true;
// and each refusal with its exact path, refusing the whole file. No
// default stands in for a missing or malformed value.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { decodeChecksSetting } from "../../src/format/tarlatan-config-checks.ts"
import { decoded, file } from "./tarlatan-config-fixtures.ts"

/** A command as the owner writes it, with `overrides` on top. */
const command = (overrides: Record<string, unknown> = {}) => ({
  name: "test",
  argv: ["bun", "run", "test"],
  timeoutSeconds: 1800,
  ...overrides,
})

/** The decoded `checks` of a file whose `checks` key is `checks`. */
const checksOf = (checks: unknown) =>
  Result.map(decoded(file({ checks })), (config) => config.checks)

/** The reason the file is refused for `checks`, or none when it decodes. */
const refusal = (checks: unknown) =>
  Result.match(decoded(file({ checks })), {
    onFailure: (failure) => Option.some(failure.reason),
    onSuccess: () => Option.none(),
  })

/** The reason `checks.commands` holding `entries` is refused for. */
const commandsRefusal = (entries: ReadonlyArray<unknown>) =>
  refusal({ commands: entries })

/** The reason the first command, `command(overrides)`, is refused for. */
const commandRefusal = (overrides: Record<string, unknown>) =>
  commandsRefusal([command(overrides)])

/** The setup the tests configure. */
const setup = {
  argv: ["cp", "-cR", "/deps/node_modules", "."],
  timeoutSeconds: 300,
}

/** A decoded command named `name` with the fixture's argv and limit. */
const decodedCommand = (name: string, stopOnFailure: boolean) => ({
  name,
  argv: ["bun", "run", "test"],
  timeoutSeconds: 1800,
  stopOnFailure,
})

/** The reason a refused limit gives, for the first command. */
const limitReason =
  "checks.commands[0].timeoutSeconds: expected a positive integer"

describe("the checks block (dogfood-26 ruling 1)", () => {
  it("is none when the key is absent", () => {
    const absent = Result.map(decoded(file()), (config) => config.checks)
    expect(absent).toEqual(Result.succeed(Option.none()))
    expect(checksOf(undefined)).toEqual(Result.succeed(Option.none()))
    expect(decodeChecksSetting(undefined)).toEqual(
      Result.succeed(Option.none()),
    )
  })

  it("decodes setup and commands, stopOnFailure false unless true", () => {
    const checks = {
      setup,
      commands: [
        command({ name: "docs" }),
        command({ name: "check", stopOnFailure: true }),
        command({ stopOnFailure: false }),
      ],
    }
    const expected = {
      setup: Option.some(setup),
      commands: [
        decodedCommand("docs", false),
        decodedCommand("check", true),
        decodedCommand("test", false),
      ],
    }
    expect(checksOf(checks)).toEqual(Result.succeed(Option.some(expected)))
  })

  it("decodes one command with no setup", () => {
    const expected = {
      setup: Option.none(),
      commands: [decodedCommand("test", false)],
    }
    expect(checksOf({ commands: [command()] })).toEqual(
      Result.succeed(Option.some(expected)),
    )
  })

  it("refuses the block's shape and its unknown keys", () => {
    expect(refusal([])).toEqual(Option.some("checks: expected an object"))
    expect(refusal({ commands: [command()], gates: true })).toEqual(
      Option.some("checks: unknown key gates"),
    )
    expect(refusal({})).toEqual(
      Option.some("checks.commands: expected at least one command"),
    )
    expect(commandsRefusal([])).toEqual(
      Option.some("checks.commands: expected at least one command"),
    )
    expect(commandRefusal({ retries: 2 })).toEqual(
      Option.some("checks.commands[0]: unknown key retries"),
    )
    expect(commandsRefusal(["bun run test"])).toEqual(
      Option.some("checks.commands[0]: expected an object"),
    )
  })

  it("refuses a duplicate, invalid, missing or reserved name", () => {
    const twice = [command(), command({ argv: ["true"] })]
    expect(commandsRefusal(twice)).toEqual(
      Option.some('checks.commands[1].name: duplicate "test"'),
    )
    expect(commandRefusal({ name: "Test" })).toEqual(
      Option.some(
        "checks.commands[0].name: expected a lowercase letter then " +
          "lowercase letters, digits and -",
      ),
    )
    expect(commandRefusal({ name: undefined })).toEqual(
      Option.some("checks.commands[0].name: expected a string"),
    )
    expect(commandRefusal({ name: "setup" })).toEqual(
      Option.some(
        'checks.commands[0].name: "setup" is reserved for the setup entry',
      ),
    )
  })

  it("refuses an empty argv, an empty word and a word holding a NUL", () => {
    expect(commandRefusal({ argv: [] })).toEqual(
      Option.some("checks.commands[0].argv: expected at least one word"),
    )
    expect(commandRefusal({ argv: ["bun", ""] })).toEqual(
      Option.some("checks.commands[0].argv[1]: empty word"),
    )
    expect(commandRefusal({ argv: ["bun", "a\u0000b"] })).toEqual(
      Option.some("checks.commands[0].argv[1]: holds a NUL"),
    )
    expect(commandRefusal({ argv: "bun run test" })).toEqual(
      Option.some("checks.commands[0].argv: expected an array of strings"),
    )
    const emptySetup = {
      setup: { argv: [], timeoutSeconds: 1 },
      commands: [command()],
    }
    expect(refusal(emptySetup)).toEqual(
      Option.some("checks.setup.argv: expected at least one word"),
    )
  })

  it("refuses a missing or non-positive limit and a non-boolean stop", () => {
    expect(commandRefusal({ timeoutSeconds: undefined })).toEqual(
      Option.some(limitReason),
    )
    expect(commandRefusal({ timeoutSeconds: 0 })).toEqual(
      Option.some(limitReason),
    )
    expect(commandRefusal({ timeoutSeconds: 1.5 })).toEqual(
      Option.some(limitReason),
    )
    expect(commandRefusal({ stopOnFailure: "yes" })).toEqual(
      Option.some("checks.commands[0].stopOnFailure: expected a boolean"),
    )
    const noLimit = { setup: { argv: ["true"] }, commands: [command()] }
    expect(refusal(noLimit)).toEqual(
      Option.some("checks.setup.timeoutSeconds: expected a positive integer"),
    )
    const stopping = {
      setup: { argv: ["true"], timeoutSeconds: 1, stopOnFailure: true },
      commands: [command()],
    }
    expect(refusal(stopping)).toEqual(
      Option.some("checks.setup: unknown key stopOnFailure"),
    )
  })
})
