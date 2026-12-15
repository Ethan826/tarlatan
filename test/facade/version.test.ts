import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  existsSync,
  lstatSync,
  readFileSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import { configIn, withDirectory } from "./status-read-only-fixtures.ts"
import {
  copyEntry,
  development,
  entry,
  expectVersion,
  makeCheckout,
  version,
} from "./version-fixtures.ts"

it.live(
  "new behavior: a clean matching tag identifies the running checkout",
  () =>
    withRepo((dir, foreign) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        const commit = yield* git(root, "rev-parse", "HEAD")
        expectVersion(entry(root, foreign, "--version"), development(commit))
        yield* git(root, "tag", `v${version}`)
        yield* git(foreign, "tag", "v1.0.0")
        writeFileSync(`${foreign}/package.json`, '{"version":"1.0.0"}')
        const config = configIn(foreign, `${foreign}/state`)
        expectVersion(entry(root, foreign, "--version"), version)
        expectVersion(
          entry(root, foreign, "--config", config, "--version"),
          version,
        )
        expectVersion(
          entry(root, foreign, "--config", `${dir}/missing.json`, "--version"),
          version,
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "new behavior: later HEAD and wrong tags are development, " +
    "including untracked changes and excluding ignored files",
  () =>
    withDirectory((dir) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        yield* git(root, "tag", `v${version}`)
        yield* git(root, "commit", "--allow-empty", "-m", "later")
        const head = yield* git(root, "rev-parse", "HEAD")
        expectVersion(entry(root, dir, "--version"), development(head))
        yield* git(root, "tag", "v7.8.8")
        writeFileSync(`${root}/ignored`, "ignored")
        expectVersion(entry(root, dir, "--version"), development(head))
        writeFileSync(`${root}/untracked`, "visible")
        expectVersion(
          entry(root, dir, "--version"),
          `${development(head)}.dirty`,
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "new behavior: a linked worktree accepts an annotated tag " +
    "and reports tracked dirtiness at that tag",
  () =>
    withDirectory((dir) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        const linked = `${dir}/linked`
        yield* git(root, "tag", "-a", `v${version}`, "-m", "annotated")
        yield* git(root, "worktree", "add", "--detach", linked, "HEAD")
        symlinkSync(`${root}/node_modules`, `${linked}/node_modules`)
        expectVersion(entry(linked, dir, "--version"), version)
        const head = yield* git(root, "rev-parse", "HEAD")
        writeFileSync(`${linked}/tracked`, "changed\n")
        expectVersion(
          entry(linked, dir, "--version"),
          `${development(head)}.dirty`,
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "new behavior: unsafe git attribute sources never yield a release",
  () =>
    withDirectory((dir) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        yield* git(root, "tag", `v${version}`)
        writeFileSync(`${root}/.git/info/attributes`, "* filter=unexpected\n")
        const reason = "git attribute sources could not be verified"
        expectVersion(
          entry(root, dir, "--version"),
          `${version} (unverified: ${reason})`,
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "new behavior: missing repository, parent discovery, and failing git " +
    "have distinct reasons and exit zero",
  () =>
    withRepo((dir, foreign) =>
      Effect.gen(function* () {
        const loose = `${dir}/loose`
        const nested = `${foreign}/nested`
        copyEntry(loose)
        copyEntry(nested)
        const root = yield* makeCheckout(dir)
        writeFileSync(`${root}/.git/config`, "[broken\n")
        expectVersion(
          entry(loose, foreign, "--version"),
          `${version} (unverified: no git repository)`,
        )
        expectVersion(
          entry(nested, foreign, "--version"),
          `${version} (unverified: git discovered a different root)`,
        )
        expectVersion(
          entry(root, foreign, "--version"),
          `${version} (unverified: git could not read the worktree root)`,
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "new behavior: an unusable package version is unknown",
  () =>
    withDirectory((dir) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        writeFileSync(`${root}/package.json`, "{}")
        expectVersion(
          entry(root, dir, "--version"),
          "unknown (unverified: package.json version could not be read)",
        )
      }),
    ),
  repositoryMillis,
)

it.live(
  "regression guard: version leaves the index untouched with stale stat data",
  () =>
    withDirectory((dir) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(dir)
        yield* git(root, "tag", `v${version}`)
        const earlier = new Date("2000-01-01T00:00:00Z")
        utimesSync(`${root}/tracked`, earlier, earlier)
        const index = `${root}/.git/index`
        const before = readFileSync(index)
        const stat = lstatSync(index, { bigint: true })
        expectVersion(entry(root, dir, "--version"), version)
        expect(readFileSync(index)).toEqual(before)
        expect(lstatSync(index, { bigint: true }).ino).toBe(stat.ino)
        expect(existsSync(`${index}.lock`)).toBe(false)
      }),
    ),
  repositoryMillis,
)
