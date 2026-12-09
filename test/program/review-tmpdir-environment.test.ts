// Dogfood-33 rulings 2 and 3, through Program with the fake Codex, which
// records its argv and environment: during a session review the temporary
// directory exists, is 0700, is a real path under the scratch directory
// with the launch's prefix, and `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX`,
// `XDG_CACHE_HOME` and two configured cache variables equal their exact
// paths, overriding inherited values; the rest of the environment is the
// reviewer's own. Two task reviews get distinct directories, the first
// removed before the second is made. With a non-empty `config.toml`
// seeded in the Codex home, neither review publishes to it or changes it
// (its bytes, inode and modification time). Counterexamples: a shared
// directory across launches; an inherited `TMPDIR` winning; a cache
// variable unset or two sharing a path; the review writing Codex's
// shared config. New behavior; at the base (fe5c0d1) a review sets none
// of these variables.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import {
  existsSync,
  lstatSync,
  realpathSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { scratchVariables } from "./review-tmpdir-fixtures.ts"
import { temporaryDirectories, tmpDirIn } from "./review-tmpdir-harness.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The cache names these tests configure. */
const cacheNames = ["GOCACHE", "GOLANGCI_LINT_CACHE"]

/** Tarlatan's environment: a path and values the review must override. */
const parent = {
  PATH: "/usr/bin",
  TMPDIR: "/inherited/tmp",
  TMP: "/inherited/tmp",
  TEMP: "/inherited/tmp",
  TMPPREFIX: "/inherited/zsh",
  XDG_CACHE_HOME: "/inherited/cache",
  xcrun_db: "/inherited/xcrun_db",
  GOCACHE: "/inherited/go",
  GOLANGCI_LINT_CACHE: "/inherited/lint",
}

/** What the client saw of its temporary directory while it ran. */
interface Seen {
  readonly exists: boolean
  readonly mode: number
  readonly real: string
}

/** `harness` with `parent` as tarlatan's environment and the names set. */
const configured = (harness: Harness): Harness => ({
  ...harness,
  context: {
    capabilities: {
      ...harness.context.capabilities,
      parentEnvironment: parent,
    },
    settings: {
      ...harness.context.settings,
      reviewerCacheVariables: cacheNames,
    },
  },
})

/** A clean review that records what it sees of its `TMPDIR` into `seen`. */
const seeing = (seen: Array<Seen>) => ({
  ...codexReviewClean,
  alongside: (launch: ClientLaunch) => {
    const tmp = launch.env.TMPDIR ?? "/nowhere"
    seen.push({
      exists: existsSync(tmp),
      mode: existsSync(tmp) ? lstatSync(tmp).mode & 0o777 : 0,
      real: existsSync(tmp) ? realpathSync(tmp) : "",
    })
  },
})

const sessionReviewEnvironment = (base: Harness) =>
  Effect.gen(function* () {
    const harness = configured(base)
    yield* afterImplement(harness)
    const seen: Array<Seen> = []
    const recorded = yield* reviewed(harness, seeing(seen))
    const launch = Arr.last(harness.client.launches).pipe(Option.getOrUndefined)
    const tmp = Option.getOrElse(tmpDirIn(launch), () => "")
    const scratch = realpathSync(`${harness.dir}/scratch`)
    const sessionId = yield* sessionIdOf(harness)
    expect(tmp.startsWith(`${scratch}/${sessionId}.${recorded.opId}.`)).toBe(
      true,
    )
    expect(seen).toEqual([{ exists: true, mode: 0o700, real: tmp }])
    const homes = codexHomePaths(harness.dir)
    expect(launch?.env).toEqual({
      PATH: "/usr/bin",
      HOME: `${tmp}/home`,
      CODEX_HOME: homes.codexHome,
      ...scratchVariables(tmp, cacheNames),
    })
    expect(temporaryDirectories(`${harness.dir}/scratch`)).toEqual([])
  })

const distinctPerLaunch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const seen: Array<Seen> = []
    yield* reviewedTask(harness, seeing(seen))
    expect(temporaryDirectories(`${harness.dir}/scratch`)).toEqual([])
    yield* reviewedTask(harness, seeing(seen))
    const [first, second] = harness.client.launches
    const firstTmp = Option.getOrElse(tmpDirIn(first), () => "")
    const secondTmp = Option.getOrElse(tmpDirIn(second), () => "")
    expect(firstTmp).not.toBe(secondTmp)
    expect(firstTmp.includes("/task-review.")).toBe(true)
    expect(secondTmp.includes("/task-review.")).toBe(true)
    expect(Arr.map(seen, (each) => each.exists)).toEqual([true, true])
  })

/** A non-empty `config.toml`, as a Codex editing launch leaves one. */
const seededConfig = 'default_permissions = "tl"\n'

/** The bytes, inode and modification time of the file at `path`. */
const footprint = (path: string) => ({
  bytes: readFileSync(path, "utf8"),
  inode: lstatSync(path, { bigint: true }).ino,
  mtime: statSync(path, { bigint: false }).mtimeMs,
})

/** Whether the harness's trace holds a publication of `path`. */
const published = (harness: Harness, path: string) =>
  Arr.some(
    harness.trace,
    (entry) => entry.kind === "publish" && Arr.contains(entry.items, path),
  )

const configUntouched = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const config = codexHomePaths(harness.dir).config
    writeFileSync(config, seededConfig)
    const before = footprint(config)
    yield* reviewed(harness, codexReviewClean)
    yield* reviewedTask(harness, codexReviewClean)
    expect(published(harness, config)).toBe(false)
    expect(footprint(config)).toEqual(before)
  })

describe("the reviewer's environment (rulings 2 and 3)", () => {
  it.effect(
    "a session review's variables, directory and cache names",
    () => withHarness({ repository: true }, sessionReviewEnvironment),
    repositoryHarnessMillis,
  )
  it.effect("two task reviews get distinct directories", () =>
    withHarness({}, distinctPerLaunch),
  )
  it.effect(
    "neither review writes the Codex home's config.toml",
    () => withHarness({ repository: true }, configUntouched),
    repositoryHarnessMillis,
  )
})
