// The walk of a directory tree for its files (dogfood-9 owner ruling 8):
// every regular file below the root, through every directory level, with
// links passed over and never followed, and none when nothing is at the
// root.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Order } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { walkFiles } from "../../src/runtime/file-walk.ts"

/** Runs `use` with a fresh directory, removed afterwards. */
const inDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-walk-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

const listsEveryDepth = (dir: string) =>
  Effect.gen(function* () {
    const root = `${dir}/sessions`
    const outside = `${dir}/outside`
    for (const path of [
      root,
      `${root}/2026`,
      `${root}/2026/11`,
      `${root}/2026/11/29`,
      outside,
    ])
      mkdirSync(path)
    writeFileSync(`${root}/2026/11/29/rollout-a.jsonl`, "a\n")
    writeFileSync(`${root}/top.txt`, "t\n")
    writeFileSync(`${outside}/rollout-b.jsonl`, "b\n")
    symlinkSync(outside, `${root}/2026/linked-directory`)
    symlinkSync(
      `${outside}/rollout-b.jsonl`,
      `${root}/2026/11/linked-file.jsonl`,
    )
    const files = Arr.sort(yield* walkFiles(root), Order.String)
    expect(files).toEqual([
      `${root}/2026/11/29/rollout-a.jsonl`,
      `${root}/top.txt`,
    ])
  })

const nothingAtRoot = (dir: string) =>
  Effect.gen(function* () {
    expect(yield* walkFiles(`${dir}/sessions`)).toEqual([])
  })

const linkedRootNotFollowed = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/real`)
    writeFileSync(`${dir}/real/rollout-a.jsonl`, "a\n")
    symlinkSync(`${dir}/real`, `${dir}/sessions`)
    expect(yield* walkFiles(`${dir}/sessions`)).toEqual([])
  })

const fileRootListed = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/sessions`, "not a directory\n")
    expect(yield* walkFiles(`${dir}/sessions`)).toEqual([`${dir}/sessions`])
  })

describe("walkFiles", () => {
  it.effect(
    "lists every regular file at every depth, and passes over links to files " +
      "and to directories",
    () => inDirectory(listsEveryDepth),
  )
  it.effect("lists nothing when nothing is at the root", () =>
    inDirectory(nothingAtRoot),
  )
  it.effect(
    "lists nothing when the root is itself a link, which is not followed",
    () => inDirectory(linkedRootNotFollowed),
  )
  it.effect("lists the root itself when it is a regular file", () =>
    inDirectory(fileRootListed),
  )
})
