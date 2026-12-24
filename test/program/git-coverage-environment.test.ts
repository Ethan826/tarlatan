// The production `worktreeProgram` runs git with the same environment as
// the factory over the real `startGit` (plan B11b, B11d): a smudge filter
// that `$HOME/.config/git/attributes` declares is `/usr/bin/env`, so the
// checked-out file holds the environment git ran with. B11c refuses
// `info/attributes` and a repository `core.attributesFile`, so the probe
// uses git's default attributes file under the injected HOME, which the
// clean environment leaves in force and the attribute check does not read.
// Split from git-coverage.test.ts; its full header is in
// git-coverage-definition.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import {
  worktreeProgram,
  worktreeProgramWith,
} from "../../src/program/worktree.ts"
import { startGit } from "../../src/runtime/git.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import { tmpdirLines } from "../runtime/git-temporary-directory-fixture.ts"

/**
 * Commits `a.txt`, makes `/usr/bin/env` its smudge filter through
 * `<home>/.config/git/attributes`, and returns `home`, a new directory
 * under `dir`.
 */
const plantEnvironmentProbe = (dir: string, owner: string) =>
  Effect.gen(function* () {
    writeFileSync(`${owner}/a.txt`, "text\n")
    yield* git(owner, "add", "a.txt")
    yield* git(owner, "commit", "--quiet", "-m", "file")
    const home = `${dir}/probe-home`
    mkdirSync(home)
    mkdirSync(`${home}/.config`)
    mkdirSync(`${home}/.config/git`)
    writeFileSync(`${home}/.config/git/attributes`, "a.txt filter=probe\n")
    yield* git(owner, "config", "filter.probe.smudge", "/usr/bin/env")
    return home
  })

/**
 * The environment the smudge filter saw, as sorted lines, without
 * `GIT_DIR`, which git sets to the new worktree's own directory.
 */
const filterEnvironment = (worktree: string) =>
  readFileSync(`${worktree}/a.txt`, "utf8")
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("GIT_DIR="))
    .sort()

const productionMatchesFactory = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const home = yield* plantEnvironmentProbe(dir, owner)
    const request = (name: string) => ({
      ownerCheckout: owner,
      path: `${dir}/${name}`,
      name,
      start: Option.none(),
    })
    const production = yield* worktreeProgram(home).createWorktree(
      request("production"),
    )
    const reference = yield* worktreeProgramWith(
      startGit,
      noAttributeAllowance,
    )(home).createWorktree(request("reference"))
    yield* worktreeProgram(home).identifyWorktree(production)
    const environment = filterEnvironment(production.path)
    expect(environment).toEqual(filterEnvironment(reference.path))
    expect(environment).toEqual(
      expect.arrayContaining([
        `HOME=${home}`,
        "GIT_CONFIG_NOSYSTEM=1",
        "GIT_CONFIG_GLOBAL=/dev/null",
        "GIT_ATTR_SOURCE=4b825dc642cb6eb9a060e54bf8d69288fbe24904",
      ]),
    )
    expect(environment.filter((line) => line.startsWith("TMPDIR="))).toEqual(
      tmpdirLines(),
    )
  })

describe("Program's git commands", () => {
  it.effect(
    "the production entry points run git with the same environment as the " +
      "factory over startGit",
    () =>
      withRepo((dir, owner) =>
        productionMatchesFactory(resolve(dir), resolve(owner)),
      ),
    repositoryMillis,
  )
})
