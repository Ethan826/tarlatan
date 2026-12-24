// The CLI's `worktree create` checks out a file whose blob is missing
// locally. The local promisor remote's upload-pack wrapper records its
// environment during the fetch (dogfood-50, test fact 4).
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { shellWord } from "../../src/format/shell-word.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import { script } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"

const root = `${import.meta.dirname}/../..`
const entry = `${root}/src/facade/main.ts`
const fileContent = "text\n"

/**
 * The time budget in milliseconds for the test and its CLI child. It
 * covers preparing the two repositories, starting Bun, and creating a
 * worktree with an on-demand fetch.
 */
const entryMillis = 2 * repositoryMillis

/** Leaves the committed file's object available only from the local remote. */
const prepareFetchProbe = Effect.fnUntraced(function* (layout: Layout) {
  const { owner } = layout
  const remote = `${layout.root}/src.git`
  const uploadPack = `${layout.root}/upload-pack`
  const captured = `${layout.root}/git-environment`

  writeFileSync(`${owner}/a.txt`, fileContent)
  yield* git(owner, "add", "a.txt")
  yield* git(owner, "commit", "--quiet", "-m", "file")
  const blob = yield* git(owner, "rev-parse", "HEAD:a.txt")
  yield* git(layout.root, "clone", "--quiet", "--bare", owner, remote)
  yield* git(remote, "config", "uploadpack.allowAnySHA1InWant", "true")
  yield* git(remote, "config", "uploadpack.allowFilter", "true")

  script(
    uploadPack,
    `#!/bin/sh\n/usr/bin/env -0 > ${shellWord(captured)}\n` +
      'exec git-upload-pack "$@"\n',
  )
  yield* git(owner, "config", "core.repositoryformatversion", "1")
  yield* git(owner, "config", "extensions.partialClone", "p")
  yield* git(owner, "config", "remote.p.url", remote)
  yield* git(owner, "config", "remote.p.promisor", "true")
  yield* git(owner, "config", "remote.p.partialclonefilter", "blob:none")
  yield* git(owner, "config", "remote.p.uploadpack", shellWord(uploadPack))
  renameSync(
    `${owner}/.git/objects/${blob.slice(0, 2)}/${blob.slice(2)}`,
    `${layout.root}/removed-blob`,
  )
  return captured
})

/** The planted variables, each value distinct and no one inside another. */
const plantedIn = (dir: string) => ({
  TMPDIR: `${dir}/planted-tmpdir`,
  TMP: `${dir}/planted-tmp-variable`,
  TEMP: `${dir}/planted-temp-variable`,
  GIT_DIR: `${dir}/planted-git-dir/.git`,
  TARLATAN_PARENT_ONLY: "planted-marker-value",
})

const plantedReachGit = Effect.fnUntraced(function* (layout: Layout) {
  const captured = yield* prepareFetchProbe(layout)
  const planted = plantedIn(layout.root)
  mkdirSync(planted.TMPDIR)
  const args = [entry, "--config", layout.configPath, "worktree", "create"]
  const child = spawnSync(process.execPath, args, {
    cwd: root,
    env: { PATH: "/usr/bin:/bin", ...planted },
    encoding: "utf8",
    timeout: entryMillis,
    killSignal: "SIGKILL",
  })
  // Git drops GIT_DIR before invoking upload-pack. A successful checkout
  // shows that git itself never received the planted nonexistent GIT_DIR.
  expect(child.status, child.stderr).toBe(0)
  expect(readFileSync(`${layout.supervisor}/a.txt`, "utf8")).toBe(fileContent)
  // `env -0` ends each variable with NUL, so a value holding a newline,
  // such as a TMPDIR under a directory whose name has one, stays whole.
  const seen = readFileSync(captured, "utf8").split("\0")
  expect(seen).toContain(`TMPDIR=${planted.TMPDIR}`)
  const others = [
    planted.TMP,
    planted.TEMP,
    planted.GIT_DIR,
    planted.TARLATAN_PARENT_ONLY,
  ]
  const hasPlantedValue = (line: string) =>
    others.some((value) => line.includes(value))
  const hasAlternateTemp = (line: string) => /^(TMP|TEMP)=/.test(line)
  expect(seen.filter(hasPlantedValue)).toEqual([])
  expect(seen.filter(hasAlternateTemp)).toEqual([])
})

describe("git under tarlatan's planted environment", () => {
  it.effect(
    "sees the planted TMPDIR and none of TMP, TEMP, GIT_DIR or the marker",
    () => withLayout(plantedReachGit),
    entryMillis,
  )
})
