// The reviewer's own login on disk (dogfood-9 owner ruling 5): review
// requires a regular file no other path names, which a link, a FIFO or a
// hard link to the owner's login does not satisfy, and the login command
// survives a state directory with a space and an apostrophe. A forbidden
// entry under `codex/` whose `lstat` fails with anything but ENOENT is
// named as uninspected, never as held (finding D9-REVIEW-8). Each test
// runs in its own temporary state directory.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  MutableRef,
  Result,
  Schema,
  String,
} from "effect"
import { spawnSync } from "node:child_process"
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  type CodexHomeReading,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import {
  judgeCodexHome,
  nothingCreated,
} from "../../src/features/codex-home.ts"
import { shellWord } from "../../src/format/shell-word.ts"
import {
  codexHomePaths,
  codexLoginCommand,
  judgedCodexHome,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"
import {
  localLstat,
  type Lstat,
  readCodexHome,
  readCodexHomeWith,
} from "../../src/runtime/codex-home.ts"
import {
  inStateDir,
  namesNoPlanted,
  plantedCodexHome,
  standInLogin,
} from "./codex-home-fixtures.ts"

// The failure is injected at the file system's boundary, an `lstat` that
// fails with EACCES under `codex/` as an unprivileged user's would under
// an unsearchable directory (finding D9-REVIEW-13): a directory's mode
// alone does not deny root or a process with CAP_DAC_OVERRIDE, so the
// test does not depend on the privileges of the user running it.

/** The forbidden entries under `codex/`, in the order the reasons name them. */
const codexForbidden = [
  "AGENTS.md",
  "AGENTS.override.md",
  "config.toml",
  "skills",
]

/** The error code of a search permission the user lacks. */
const deniedCode = "EACCES"

/** The message the injected `lstat` fails with for `path`, worded as Node words it. */
const deniedMessage = (path: string) =>
  `${deniedCode}: permission denied, lstat '${path}'`

/**
 * The file system's `lstat`, except that every path strictly under
 * `directory` fails with EACCES, each such path appended to `denied`.
 */
const deniedUnder =
  (
    directory: string,
    denied: MutableRef.MutableRef<ReadonlyArray<string>>,
  ): Lstat =>
  (path) =>
    String.startsWith(`${directory}/`)(path)
      ? Effect.andThen(
          Effect.sync(() => MutableRef.update(denied, Arr.append(path))),
          Effect.fail({ code: deniedCode, message: deniedMessage(path) }),
        )
      : localLstat(path)

/** The reasons `reading` refuses the home at `root` with; none when it passes. */
const reasonsOf = (root: string, reading: CodexHomeReading) =>
  Result.match(judgeCodexHome(root, reading, nothingCreated), {
    onSuccess: () => [],
    onFailure: (refused) => refused.reasons,
  })

const refusesDeniedAsUninspected = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    expect(reasonsOf(paths.root, yield* readCodexHome(paths.root))).toEqual([])
    const denied = MutableRef.make<ReadonlyArray<string>>([])
    const reading = yield* readCodexHomeWith(
      deniedUnder(paths.codexHome, denied),
    )(paths.root)
    const forbiddenPaths = Arr.map(
      codexForbidden,
      (name) => `${paths.codexHome}/${name}`,
    )
    expect(MutableRef.get(denied)).toEqual(
      Arr.append(forbiddenPaths, paths.login),
    )
    expect(reading.planted).toEqual([])
    const reasons = reasonsOf(paths.root, reading)
    expect(reasons).toEqual(
      Arr.map(
        codexForbidden,
        (name) =>
          `could not inspect codex/${name}, which the reviewer would load if present: ` +
          deniedMessage(`${paths.codexHome}/${name}`),
      ),
    )
    expect(namesNoPlanted(reasons)).toBe(true)
    expect(readdirSync(paths.codexHome)).toEqual([])
  })

const refusesMissingLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    const failure = yield* Effect.flip(preparedCodexHome(paths))
    expect(failure).toBeInstanceOf(CodexLoginMissing)
    expect(failure).toMatchObject({
      path: `${stateDir}/codex-home/codex/auth.json`,
      command:
        `HOME=${shellWord(`${stateDir}/codex-home/home`)} CODEX_HOME=${shellWord(`${stateDir}/codex-home/codex`)} ` +
        `codex -c cli_auth_credentials_store=file login`,
    })
  })

const refusesLinkedLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    const ownerLogin = `${stateDir}/owner-auth.json`
    writeFileSync(ownerLogin, standInLogin)
    symlinkSync(ownerLogin, paths.login)
    expect(yield* Effect.flip(preparedCodexHome(paths))).toBeInstanceOf(
      CodexLoginMissing,
    )
    expect(lstatSync(paths.login).isSymbolicLink()).toBe(true)
  })

const refusesFifoLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    expect(
      spawnSync("/usr/bin/mkfifo", [paths.login], { encoding: "utf8" }).status,
    ).toBe(0)
    const made = lstatSync(paths.login)
    expect([made.isFile(), made.isDirectory(), made.isSymbolicLink()]).toEqual([
      false,
      false,
      false,
    ])
    expect(yield* Effect.flip(preparedCodexHome(paths))).toBeInstanceOf(
      CodexLoginMissing,
    )
    expect((yield* judgedCodexHome(paths)).loginPresent).toBe(false)
  })

const refusesHardLinkedLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    const ownerLogin = `${stateDir}/owner-auth.json`
    writeFileSync(ownerLogin, standInLogin)
    linkSync(ownerLogin, paths.login)
    const made = lstatSync(paths.login)
    expect([made.isFile(), made.isSymbolicLink(), made.nlink]).toEqual([
      true,
      false,
      2,
    ])
    expect(yield* Effect.flip(preparedCodexHome(paths))).toBeInstanceOf(
      CodexLoginMissing,
    )
    expect((yield* judgedCodexHome(paths)).loginPresent).toBe(false)
    expect(readFileSync(ownerLogin, "utf8")).toBe(standInLogin)
  })

/** A state directory's name with a space and an apostrophe, which the configuration accepts. */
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
      `${paths.home}\n${paths.codexHome}\n-c\ncli_auth_credentials_store=file\nlogin\n`,
    )
    expect(showsAsIs(command)).toBe(false)
  })

/** Whether `line`, shown as a JSON string, is the line itself between double quotes. */
const showsAsIs = (line: string) => JSON.stringify(line) === `"${line}"`

/** A state directory whose path needs no shell quoting whatever `TMPDIR` is; nothing is made there. */
const plainStateDir = "/srv/tarlatan/state"

const plainLoginCommandShownAsIs = () =>
  Effect.sync(() => {
    const paths = codexHomePaths(plainStateDir)
    const line = codexLoginCommand(paths)
    expect(line).toBe(
      `HOME=${paths.home} CODEX_HOME=${paths.codexHome} codex -c cli_auth_credentials_store=file login`,
    )
    expect([String.includes('"')(line), String.includes("\\")(line)]).toEqual([
      false,
      false,
    ])
    expect(showsAsIs(line)).toBe(true)
    expect(shellRun(line)).toBe(
      `${paths.home}\n${paths.codexHome}\n-c\ncli_auth_credentials_store=file\nlogin\n`,
    )
  })

describe("preparedCodexHome", () => {
  it.effect(
    "refuses a codex/ whose entries lstat cannot inspect (EACCES), naming them as uninspected, not as held",
    () => inStateDir(refusesDeniedAsUninspected),
  )
  it.effect(
    "refuses a missing login with the exact command the owner runs",
    () => inStateDir(refusesMissingLogin),
  )
  it.effect("refuses a login that is a link to a file, as missing", () =>
    inStateDir(refusesLinkedLogin),
  )
  it.effect(
    "refuses a login that is a FIFO, as missing, and never opens it",
    () => inStateDir(refusesFifoLogin),
  )
  it.effect(
    "refuses a login hard-linked to the owner's auth.json, as missing",
    () => inStateDir(refusesHardLinkedLogin),
  )
  it.effect(
    "gives a login command whose paths stay whole under a state directory with a space and an apostrophe",
    () => inStateDir(loginCommandQuoted),
  )
  it.effect(
    "gives, for a plain state directory, the exact login line, with no quote or backslash for JSON to escape",
    () => plainLoginCommandShownAsIs(),
  )
})
