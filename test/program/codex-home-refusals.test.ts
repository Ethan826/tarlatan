// The reviewer's Codex home refused on disk (dogfood-9 owner ruling 4):
// review refuses a linked, wider, special-bit or contaminated home with
// every reason (a linked directory's own mode among them) and touches
// nothing (a missing subdirectory beside an unsafe one is not created
// either). Nothing under a linked directory is inspected, so a link's
// target cannot contaminate the reasons. Each test runs in its own
// temporary state directory.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import {
  fullModeOf,
  inStateDir,
  linkReasons,
  modeOf,
  namesIn,
  octal,
  plantedCodexLogin,
  privateDirectory,
  privateMode,
  refusalOf,
  removed,
  standInLogin,
} from "./codex-home-fixtures.ts"

/** Group and others may read and search: wider than the home allows. */
const openMode = 0o755

/** The sticky bit of st_mode. */
const stickyBit = 0o1000

/** 0700 with the sticky bit, as `chmod` spells it. */
const stickyPrivateMode = "1700"

/**
 * Gives the directory at `path` mode 1700, 0700 with the sticky bit, by
 * running `/bin/chmod`, and returns all its mode bits as they read back.
 * Bun 1.3.6's own `chmodSync`, `promises.chmod` and `fchmodSync` drop the
 * special bits (0o1700 reads back 700, measured by the coordinator), while
 * the `chmod` command keeps them; an ordinary user may set the sticky bit
 * on a directory of their own on macOS and Linux, unlike set-group-id,
 * which macOS refuses when the directory's group is not the user's.
 */
const withStickyBit = (path: string) => {
  expect(
    spawnSync("/bin/chmod", [stickyPrivateMode, path], { encoding: "utf8" })
      .status,
  ).toBe(0)
  return fullModeOf(path)
}

const refusesLinkedCodex = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    const ownerCodex = `${stateDir}/owner-dot-codex`
    privateDirectory(ownerCodex)
    writeFileSync(`${ownerCodex}/config.toml`, 'model = "other"\n')
    writeFileSync(`${ownerCodex}/auth.json`, standInLogin)
    removed(paths.codexHome)
    symlinkSync(ownerCodex, paths.codexHome)
    expect(yield* refusalOf(paths)).toEqual(
      linkReasons("codex/", paths.codexHome),
    )
    expect(lstatSync(paths.codexHome).isSymbolicLink()).toBe(true)
    expect(namesIn(ownerCodex)).toEqual(["auth.json", "config.toml"])
  })

const refusesLinkedHome = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    const elsewhere = `${stateDir}/elsewhere`
    privateDirectory(elsewhere)
    mkdirSync(`${elsewhere}/.agents`)
    removed(paths.home)
    symlinkSync(elsewhere, paths.home)
    expect(yield* refusalOf(paths)).toEqual(linkReasons("home/", paths.home))
    expect(lstatSync(paths.home).isSymbolicLink()).toBe(true)
  })

const refusesLinkedRoot = (stateDir: string) =>
  Effect.gen(function* () {
    const target = `${stateDir}/target`
    privateDirectory(target)
    const paths = codexHomePaths(stateDir)
    symlinkSync(target, paths.root)
    expect(yield* refusalOf(paths)).toContain("codex-home is a symbolic link")
    expect(readdirSync(target)).toEqual([])
  })

const refusesOpenMode = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    chmodSync(paths.codexHome, openMode)
    expect(yield* refusalOf(paths)).toEqual(["codex/ has mode 755, not 700"])
    expect(modeOf(paths.codexHome)).toBe(openMode)
  })

const refusesSpecialBit = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    const mode = withStickyBit(paths.codexHome)
    expect(mode).not.toBe(privateMode)
    expect(mode).toBe(privateMode | stickyBit)
    expect(modeOf(paths.codexHome)).toBe(privateMode)
    expect(yield* refusalOf(paths)).toEqual([
      `codex/ has mode ${mode.toString(octal)}, not 700`,
    ])
    expect(fullModeOf(paths.codexHome)).toBe(mode)
  })

const refusesUnsafeBesideMissing = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    const ownerCodex = `${stateDir}/owner-dot-codex`
    privateDirectory(ownerCodex)
    writeFileSync(`${ownerCodex}/auth.json`, standInLogin)
    removed(paths.codexHome)
    symlinkSync(ownerCodex, paths.codexHome)
    removed(paths.home)
    expect(yield* refusalOf(paths)).toEqual(
      linkReasons("codex/", paths.codexHome),
    )
    expect(existsSync(paths.home)).toBe(false)
    expect(namesIn(paths.root)).toEqual([Clients.Codex])
    expect(namesIn(ownerCodex)).toEqual(["auth.json"])
  })

/**
 * A home holding the forbidden entry `planted`, a directory or a file, is
 * refused and the entry stays.
 */
const refusesPlanted =
  (planted: string, directory: boolean) => (stateDir: string) =>
    Effect.gen(function* () {
      const paths = plantedCodexLogin(stateDir)
      const path = `${paths.root}/${planted}`
      if (directory) mkdirSync(path)
      else writeFileSync(path, "planted\n")
      expect(yield* refusalOf(paths)).toEqual([
        `holds ${planted}, which the reviewer would load`,
      ])
      expect(existsSync(path)).toBe(true)
    })

const refusesPlantedUserSkill = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    const skill = `${paths.home}/.agents/skills/user-skill`
    for (const path of [
      `${paths.home}/.agents`,
      `${paths.home}/.agents/skills`,
      skill,
    ])
      mkdirSync(path)
    writeFileSync(`${skill}/SKILL.md`, "---\nname: user-skill\n---\n")
    expect(yield* refusalOf(paths)).toEqual([
      "holds home/.agents, which the reviewer would load",
    ])
    expect(existsSync(`${skill}/SKILL.md`)).toBe(true)
  })

describe("preparedCodexHome", () => {
  it.effect(
    "refuses a codex/ linked to the owner's ~/.codex, naming nothing in " +
      "its target, and touches neither",
    () => inStateDir(refusesLinkedCodex),
  )
  it.effect("refuses a linked home/ and looks for nothing in its target", () =>
    inStateDir(refusesLinkedHome),
  )
  it.effect(
    "refuses a linked codex-home and creates nothing in its target",
    () => inStateDir(refusesLinkedRoot),
  )
  it.effect(
    "refuses a subdirectory at 0755 and leaves its mode as it was",
    () => inStateDir(refusesOpenMode),
  )
  it.effect(
    "refuses a subdirectory at 0700 with a special bit, whose permission " +
      "bits alone read 0700",
    () => inStateDir(refusesSpecialBit),
  )
  it.effect(
    "refuses a linked codex/ beside a missing home/ without creating home/",
    () => inStateDir(refusesUnsafeBesideMissing),
  )
  it.effect.each([
    { planted: "codex/AGENTS.md", directory: false },
    { planted: "codex/AGENTS.override.md", directory: false },
    { planted: "codex/config.toml", directory: false },
    { planted: "codex/skills", directory: true },
    { planted: "home/.agents", directory: true },
    { planted: "home/.codex", directory: true },
  ])(
    "refuses a home holding $planted and leaves it there",
    ({ planted, directory }) => inStateDir(refusesPlanted(planted, directory)),
  )
  it.effect("refuses a planted home/.agents/skills/ skill", () =>
    inStateDir(refusesPlantedUserSkill),
  )
})
