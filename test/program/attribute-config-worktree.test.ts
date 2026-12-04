// The startup check reads the configuration from inside the supervisor
// worktree: a `core.attributesFile` set only in the worktree's
// `config.worktree` and an `includeIf` added after creation are refused.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { rmSync } from "node:fs"
import {
  AttributeRefusalReasons as Reasons,
  AttributeSources as Sources,
} from "../../src/domain/attributes.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import {
  createWorktree,
  identifyWorktree,
  request,
} from "./git-hazard-fixtures.ts"
import {
  kinds,
  plantMarkerFilter,
  refusalsOf,
  written,
} from "./attribute-fixtures.ts"
import {
  attributesFile,
  onTarlatanBranch,
} from "./attribute-config-fixtures.ts"

/**
 * Creates the worktree with the marker filter configured, then sets
 * `core.attributesFile` in the worktree's own `config.worktree`. Returns
 * the worktree and the marker.
 */
const createThenSetWorktreeConfig = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const marker = yield* plantMarkerFilter(dir, owner)
    const created = yield* createWorktree(request(owner, dir))
    yield* git(owner, "config", "extensions.worktreeConfig", "true")
    yield* git(
      created.path,
      "config",
      "--worktree",
      "core.attributesFile",
      attributesFile(dir),
    )
    expect(
      yield* git(
        owner,
        "config",
        "--get",
        "--default",
        "unset",
        "core.attributesFile",
      ),
    ).toBe("unset")
    return { created, marker }
  })

const worktreeConfigControl = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const { created, marker } = yield* createThenSetWorktreeConfig(dir, owner)
    rmSync(`${created.path}/a.txt`, { recursive: false, force: false })
    yield* git(created.path, "checkout", "--", "a.txt")
    expect(written(marker)).toBe(true)
  })

const worktreeConfigRefused = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const { created, marker } = yield* createThenSetWorktreeConfig(dir, owner)
    const refusals = yield* refusalsOf(identifyWorktree(created))
    expect(
      refusals.map((each) => [each.source, each.reason, each.detail]),
    ).toEqual([
      [Sources.AttributesFile, Reasons.Configured, `${dir}/attributes\n`],
    ])
    expect(written(marker)).toBe(false)
  })

const includeIfLaterRefused = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const created = yield* createWorktree(request(owner, dir))
    yield* git(owner, "config", onTarlatanBranch, `${dir}/absent`)
    expect(kinds(yield* refusalsOf(identifyWorktree(created)))).toEqual([
      [Sources.ConditionalInclude, Reasons.Configured],
    ])
  })

describe(
  "the startup check reads config from " + "inside the supervisor worktree",
  () => {
    it.effect(
      "control: a checkout in the worktree runs the filter its " +
        "config.worktree names",
      () => withRepo(worktreeConfigControl),
      repositoryMillis,
    )
    it.effect(
      "refuses a core.attributesFile set only in the " +
        "worktree's config.worktree",
      () => withRepo(worktreeConfigRefused),
      repositoryMillis,
    )
    it.effect(
      "refuses an includeIf added after creation",
      () => withRepo(includeIfLaterRefused),
      repositoryMillis,
    )
  },
)
