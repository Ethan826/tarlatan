// The reviewer's Codex home made on disk (dogfood-9 owner ruling 4):
// review prepares `<stateDir>/codex-home` with `home/` and `codex/`, each
// 0700, creates a missing subdirectory under an existing home, and allows
// Codex's own files. A creation that fails, injected at the file system's
// boundary as a read-only file system or a denied write would fail it
// whatever the privileges of the user running the test, leaves the
// directory missing, and the refusal names the failure beside it
// (finding D9-REVIEW-19). Each test runs in its own temporary state
// directory.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema, String } from "effect"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import { HomeUnreadable } from "../../src/domain/git-home.ts"
import {
  type CodexHomePaths,
  codexHomePaths,
  type MakeDirectory,
  preparedCodexHome,
  preparedCodexHomeWith,
} from "../../src/program/codex-home.ts"
import { createHome } from "../../src/runtime/git-home.ts"
import {
  inStateDir,
  modeOf,
  namesIn,
  plantedCodexLogin,
  privateMode,
  removed,
  standInLogin,
} from "./codex-home-fixtures.ts"

const createsWhenAbsent = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(stateDir)
    const failure = yield* Effect.flip(preparedCodexHome(paths))
    expect(failure).toBeInstanceOf(CodexLoginMissing)
    expect([
      modeOf(paths.root),
      modeOf(paths.home),
      modeOf(paths.codexHome),
    ]).toEqual([privateMode, privateMode, privateMode])
    expect(namesIn(paths.root)).toEqual([Clients.Codex, "home"])
    expect(readdirSync(paths.home)).toEqual([])
    expect(readdirSync(paths.codexHome)).toEqual([])
  })

const createsMissingSubdirectory = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    removed(paths.home)
    yield* preparedCodexHome(paths)
    expect(modeOf(paths.home)).toBe(privateMode)
    expect(readFileSync(paths.login, "utf8")).toBe(standInLogin)
  })

/**
 * Codex's own files, from the research note's probe of a fresh `CODEX_HOME`.
 */
const codexOwnFiles = [
  "installation_id",
  "state.sqlite",
  "state.sqlite-wal",
  "state.sqlite-shm",
  "logs.sqlite",
]

/** Codex's own directories, from the same probe. */
const codexOwnDirectories = [
  "sessions",
  "shell_snapshots",
  "thread-writer-locks",
  "tmp",
]

const allowsCodexOwnFiles = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    for (const name of codexOwnFiles)
      writeFileSync(`${paths.codexHome}/${name}`, "")
    for (const name of codexOwnDirectories)
      mkdirSync(`${paths.codexHome}/${name}`)
    yield* preparedCodexHome(paths)
  })

/**
 * The message `mkdir` fails with on a read-only file system, worded as Node
 * words it.
 */
const readOnlyMessage = (path: string) =>
  `EROFS: read-only file system, mkdir '${path}'`

/**
 * Runtime's directory creation, except that a path ending in `suffix`
 * fails as on a read-only file system and nothing is made there.
 */
const readOnlyAt =
  (suffix: string): MakeDirectory =>
  (path) =>
    String.endsWith(suffix)(path)
      ? Effect.fail(new HomeUnreadable({ reason: readOnlyMessage(path) }))
      : createHome(path)

/**
 * The reasons of a refused home prepared with `makeDirectory`, or a marker no
 * test expects.
 */
const refusalWith = (makeDirectory: MakeDirectory, paths: CodexHomePaths) =>
  Effect.map(
    Effect.flip(preparedCodexHomeWith(makeDirectory)(paths)),
    (failure) =>
      Schema.is(CodexHomeRefused)(failure)
        ? failure.reasons
        : ["<not CodexHomeRefused>"],
  )

const namesFailedSubdirectory = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    removed(paths.codexHome)
    expect(yield* refusalWith(readOnlyAt(`/${Clients.Codex}`), paths)).toEqual([
      "codex/ is missing",
      `codex/ could not be created: ${readOnlyMessage(paths.codexHome)}`,
    ])
    expect(existsSync(paths.codexHome)).toBe(false)
  })

const namesFailedRoot = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(stateDir)
    expect(yield* refusalWith(readOnlyAt("/codex-home"), paths)).toEqual([
      "codex-home is missing",
      `codex-home could not be created: ${readOnlyMessage(paths.root)}`,
    ])
    expect(readdirSync(stateDir)).toEqual([])
  })

describe("preparedCodexHome", () => {
  it.effect(
    "creates codex-home, home/ and codex/, each 0700, when nothing is " +
      "there, then asks for the login",
    () => inStateDir(createsWhenAbsent),
  )
  it.effect(
    "creates a missing subdirectory, 0700, under an existing home",
    () => inStateDir(createsMissingSubdirectory),
  )
  it.effect("passes a home holding Codex's own files and the login", () =>
    inStateDir(allowsCodexOwnFiles),
  )
  it.effect(
    "names why a missing codex/ could not be created beside its being missing",
    () => inStateDir(namesFailedSubdirectory),
  )
  it.effect(
    "names why a missing codex-home could not be created, and creates nothing",
    () => inStateDir(namesFailedRoot),
  )
})
