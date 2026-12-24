// Every git command the Program entry points run gets the clean
// environment and the three overrides (plan B11b), and the startup
// attribute check's commands also get the recorded worktree's GIT_DIR,
// GIT_WORK_TREE and GIT_COMMON_DIR (plan B11d). The production entry
// points are `worktreeProgramWith(startGit, noAttributeAllowance)`. This
// test drives that same factory over a recording process call, which
// passes each invocation on to the real one, so creation and the startup
// check run against a real repository while every invocation is kept.
// Split from git-coverage.test.ts; its full header is in
// git-coverage-definition.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { worktreeProgramWith } from "../../src/program/worktree.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  type GitInvocation,
  type StartGit,
} from "../../src/runtime/git-runners.ts"
import {
  emptyHome,
  git,
  repositoryMillis,
  withRepo,
} from "../runtime/git-repo.ts"
import { tmpdirVariables } from "../runtime/git-temporary-directory-fixture.ts"
import {
  command,
  startsWithOverrides,
  isConfigRead,
} from "./git-coverage-fixtures.ts"

/** The real process call, which first records each invocation in `calls`. */
const recordingStart =
  (calls: Array<GitInvocation>): StartGit =>
  (invocation) =>
    Effect.andThen(
      Effect.sync(() => {
        calls.push(invocation)
      }),
      startGit(invocation),
    )

const createdAndIdentified = (dir: string, owner: string) =>
  Effect.gen(function* () {
    writeFileSync(`${owner}/.gitattributes`, "# comments only\n")
    yield* git(owner, "add", ".gitattributes")
    yield* git(owner, "commit", "--quiet", "-m", "attributes")
    const blob = yield* git(owner, "rev-parse", "HEAD:.gitattributes")
    const calls: Array<GitInvocation> = []
    const program = worktreeProgramWith(
      recordingStart(calls),
      noAttributeAllowance,
    )(emptyHome)
    const path = `${dir}/worktree`
    const created = yield* program.createWorktree({
      ownerCheckout: owner,
      path,
      name: "t",
      start: Option.none(),
    })
    yield* program.identifyWorktree(created)
    const attributeReads = [
      ["ls-tree", "--full-tree", "-r", "-t", "-z", created.base],
      ["cat-file", "blob", blob],
      ["config", "--get", "core.attributesFile"],
      ["config", "--get-regexp", "^includeif\\."],
    ]
    expect(calls.map(command)).toEqual([
      ["rev-parse", "HEAD"],
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      ...attributeReads,
      ["rev-parse", "--verify", "--quiet", "refs/heads/tarlatan/t"],
      [
        "worktree",
        "add",
        "--lock",
        "--reason",
        "tarlatan",
        "-b",
        "tarlatan/t",
        "--",
        path,
        created.base,
      ],
      ["rev-parse", "--show-toplevel"],
      ["rev-parse", "--symbolic-full-name", "HEAD"],
      ["rev-parse", "--absolute-git-dir"],
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      ["worktree", "list", "--porcelain", "-z"],
      ["rev-parse", "--absolute-git-dir"],
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      ...attributeReads,
    ])
    expect(calls.filter(isConfigRead).map((each) => each.cwd)).toEqual([
      owner,
      owner,
      created.path,
      created.path,
    ])
    expect(calls.filter((each) => !startsWithOverrides(each))).toEqual([])
    const clean = {
      PATH: "/usr/bin:/bin",
      HOME: emptyHome,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_ATTR_SOURCE: "4b825dc642cb6eb9a060e54bf8d69288fbe24904",
      ...tmpdirVariables(),
    }
    const pinned = {
      ...clean,
      GIT_DIR: created.gitDir,
      GIT_WORK_TREE: created.path,
      GIT_COMMON_DIR: created.commonDir,
    }
    const unpinnedCount = calls.length - attributeReads.length
    expect(calls.map((each) => each.env)).toStrictEqual([
      ...calls.slice(0, unpinnedCount).map(() => clean),
      ...attributeReads.map(() => pinned),
    ])
  })

describe("Program's git commands", () => {
  it.effect(
    "every git command runs clean with the overrides first, and only the " +
      "startup attribute reads are pinned",
    () =>
      withRepo((dir, owner) =>
        createdAndIdentified(resolve(dir), resolve(owner)),
      ),
    repositoryMillis,
  )
})
