// The reviewer's login command (dogfood-9 owner ruling 5) survives a state
// directory with a space and an apostrophe, and for a plain state directory
// it is the exact login line with nothing for JSON to escape. Each test runs
// in its own temporary state directory.
// Split from codex-home-login.test.ts; its full header is in
// codex-home-login.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema, String } from "effect"
import { spawnSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { CodexLoginMissing } from "../../src/domain/codex-home.ts"
import {
  codexHomePaths,
  codexLoginCommand,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"
import { inStateDir, plantedCodexHome } from "./codex-home-fixtures.ts"

/**
 * A state directory's name with a space and an apostrophe, which the
 * configuration accepts.
 */
const awkwardName = "owner's state dir"

/**
 * Runs the login command `command` in `/bin/sh` with `codex` defined as a
 * function that prints `HOME`, `CODEX_HOME` and each argument on its own
 * line, so the test sees the words the shell would hand to Codex.
 */
const shellRun = (command: string) =>
  spawnSync(
    "/bin/sh",
    [
      "-c",
      `codex() { printf '%s\\n' "$HOME" "$CODEX_HOME" "$@"; }\n${command}`,
    ],
    {
      encoding: "utf8",
    },
  ).stdout

const loginCommandQuoted = (parent: string) =>
  Effect.gen(function* () {
    const stateDir = `${parent}/${awkwardName}`
    mkdirSync(stateDir)
    const paths = plantedCodexHome(stateDir)
    const failure = yield* Effect.flip(preparedCodexHome(paths))
    expect(failure).toBeInstanceOf(CodexLoginMissing)
    const command = Schema.is(CodexLoginMissing)(failure) ? failure.command : ""
    expect(command).toBe(codexLoginCommand(paths))
    expect(shellRun(command)).toBe(
      `${paths.home}\n${paths.codexHome}\n-c\n` +
        `cli_auth_credentials_store=file\nlogin\n`,
    )
    expect(showsAsIs(command)).toBe(false)
  })

/**
 * Whether `line`, shown as a JSON string, is the line itself between double
 * quotes.
 */
const showsAsIs = (line: string) => JSON.stringify(line) === `"${line}"`

/**
 * A state directory whose path needs no shell quoting whatever `TMPDIR` is;
 * nothing is made there.
 */
const plainStateDir = "/srv/tarlatan/state"

const plainLoginCommandShownAsIs = () =>
  Effect.sync(() => {
    const paths = codexHomePaths(plainStateDir)
    const line = codexLoginCommand(paths)
    expect(line).toBe(
      `HOME=${paths.home} CODEX_HOME=${paths.codexHome} codex -c ` +
        `cli_auth_credentials_store=file login`,
    )
    expect([String.includes('"')(line), String.includes("\\")(line)]).toEqual([
      false,
      false,
    ])
    expect(showsAsIs(line)).toBe(true)
    expect(shellRun(line)).toBe(
      `${paths.home}\n${paths.codexHome}\n-c\n` +
        `cli_auth_credentials_store=file\nlogin\n`,
    )
  })

describe("preparedCodexHome", () => {
  it.effect(
    "gives a login command whose paths stay whole under a state directory " +
      "with a space and an apostrophe",
    () => inStateDir(loginCommandQuoted),
  )
  it.effect(
    "gives, for a plain state directory, the exact login line, with no " +
      "quote or backslash for JSON to escape",
    () => plainLoginCommandShownAsIs(),
  )
})
