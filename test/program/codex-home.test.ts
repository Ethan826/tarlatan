// Status's judgment of the reviewer's Codex home on disk (dogfood-9
// owner ruling 9): it judges the same reading review does and creates
// nothing, sees the login without reading it, judges the home and the
// login apart, and sees no login and no forbidden entry through a linked
// `codex-home` or `codex/`. Creation, refusals and the login under
// review are in codex-home-create, codex-home-refusals and
// codex-home-login. Each test runs in its own temporary state directory.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { chmodSync, existsSync, symlinkSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  codexHomePaths,
  codexLoginCommand,
  judgedCodexHome,
} from "../../src/program/codex-home.ts"
import {
  inStateDir,
  judgedReasons,
  linkReasons,
  namesNoPlanted,
  plantedCodexHome,
  plantedCodexLogin,
  privateDirectory,
  privateMode,
  removed,
  standInLogin,
} from "./codex-home-fixtures.ts"

const judgesMissingWithoutMaking = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(stateDir)
    const judged = yield* judgedCodexHome(paths)
    expect(Result.isFailure(judged.home)).toBe(true)
    expect(judged.loginPresent).toBe(false)
    expect(existsSync(paths.root)).toBe(false)
  })

const seesLoginWithoutReading = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    chmodSync(paths.login, 0)
    const judged = yield* judgedCodexHome(paths)
    chmodSync(paths.login, privateMode)
    expect(judged.home).toEqual(Result.void)
    expect(judged.loginPresent).toBe(true)
  })

/** The reason a planted global `AGENTS.md` refuses the home with. */
const heldReason = "holds codex/AGENTS.md, which the reviewer would load"

const judgesContaminatedWithoutLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    writeFileSync(`${paths.codexHome}/AGENTS.md`, "")
    expect(yield* judgedReasons(paths)).toEqual({
      reasons: [heldReason],
      loginPresent: false,
    })
    expect(codexLoginCommand(paths)).toContain(" login")
  })

const judgesContaminatedWithLogin = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    writeFileSync(`${paths.codexHome}/AGENTS.md`, "")
    expect(yield* judgedReasons(paths)).toEqual({
      reasons: [heldReason],
      loginPresent: true,
    })
  })

/**
 * A stand-in of the owner's own Codex home at `path`: a login, a
 * configuration and global instructions, which are forbidden.
 */
const ownerCodexAt = (path: string) => {
  privateDirectory(path)
  writeFileSync(`${path}/auth.json`, standInLogin)
  writeFileSync(`${path}/config.toml`, 'model = "other"\n')
  writeFileSync(`${path}/AGENTS.md`, "")
}

const linkedRootLoginNotSeen = (stateDir: string) =>
  Effect.gen(function* () {
    const target = `${stateDir}/elsewhere`
    privateDirectory(target)
    privateDirectory(`${target}/home`)
    ownerCodexAt(`${target}/${Clients.Codex}`)
    const paths = codexHomePaths(stateDir)
    symlinkSync(target, paths.root)
    const judged = yield* judgedReasons(paths)
    expect(judged.loginPresent).toBe(false)
    expect(judged.reasons).toContain("codex-home is a symbolic link")
    expect(namesNoPlanted(judged.reasons)).toBe(true)
  })

const linkedCodexLoginNotSeen = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexHome(stateDir)
    const ownerCodex = `${stateDir}/owner-dot-codex`
    ownerCodexAt(ownerCodex)
    removed(paths.codexHome)
    symlinkSync(ownerCodex, paths.codexHome)
    const judged = yield* judgedReasons(paths)
    expect(judged).toEqual({
      reasons: linkReasons("codex/", paths.codexHome),
      loginPresent: false,
    })
  })

describe("judgedCodexHome", () => {
  it.effect("refuses a missing home and creates nothing", () =>
    inStateDir(judgesMissingWithoutMaking),
  )
  it.effect(
    "sees the login without reading it, even when it cannot be read",
    () => inStateDir(seesLoginWithoutReading),
  )
  it.effect(
    "reports a contaminated home with no login file refused, and the login " +
      "missing",
    () => inStateDir(judgesContaminatedWithoutLogin),
  )
  it.effect(
    "reports a contaminated home with a login refused, and the login " +
      "present: the two are judged apart",
    () => inStateDir(judgesContaminatedWithLogin),
  )
  it.effect(
    "sees no login and no forbidden entry through a linked codex-home " +
      "whose target holds both",
    () => inStateDir(linkedRootLoginNotSeen),
  )
  it.effect(
    "sees no login and no forbidden entry through a linked codex/ whose " +
      "target holds both",
    () => inStateDir(linkedCodexLoginNotSeen),
  )
})
