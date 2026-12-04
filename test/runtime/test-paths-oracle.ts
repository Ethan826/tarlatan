// The path oracle's semantics and inputs (design, "Oracle"; plan Task
// 1.2; dogfood-10 ruling 14), written without calling or sharing the code
// of the checks they judge; test-paths-oracle.test.ts holds the bound, the
// seed and the comparisons. Three references:
//
// - `oracleText`, the text checks by hand: a leading `-`, plain
//   components, and picomatch's matching as per-segment expressions.
// - `oracleTree`, the file check read from a tree's model.
// - `oracleDisk`, the file check read from the disk with lstat and
//   realpath (review finding F10): lstat of every prefix, then realpath of
//   a regular file only (never a FIFO; Bun's realpath blocks on one), and
//   strict containment in the root as given. Unlike the model, it sees a
//   root reached through a link.
import { expect } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { linkSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import {
  entryNames,
  kinds,
  type Entry,
  sequences,
  oraclePlainComponent,
} from "./test-paths-oracle-checks.ts"

/** Every directory content of at most two entries, `depth` levels deep. */
export const contents = (
  depth: number,
): ReadonlyArray<ReadonlyArray<Entry>> => {
  const options = (name: string): ReadonlyArray<Entry> =>
    kinds.flatMap((kind): ReadonlyArray<Entry> =>
      kind === "directory" && depth > 1
        ? contents(depth - 1).map((children) => ({ name, kind, children }))
        : [{ name, kind, children: [] }],
    )
  const firsts = options(entryNames[0] ?? "")
  const seconds = options(entryNames[1] ?? "")
  return [
    [],
    ...firsts.map((first) => [first]),
    ...firsts.flatMap((first) => seconds.map((second) => [first, second])),
  ]
}

/** A small seeded generator (mulberry32), so the sample is the same on every
 * run. */
const generator = (start: number) => {
  let state = start
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A random content `depth` levels deep, each directory with zero to two
 * entries. */
const randomContent = (
  next: () => number,
  depth: number,
): ReadonlyArray<Entry> => {
  const count = Math.floor(next() * 3)
  return entryNames.slice(0, count).map((name) => {
    const kind = kinds[Math.floor(next() * kinds.length)] ?? "file"
    return {
      name,
      kind,
      children:
        kind === "directory" && depth > 1 ? randomContent(next, depth - 1) : [],
    }
  })
}

/** The depth of a content: 0 when empty, else one more than its deepest
 * directory's. */
const depthOf = (content: ReadonlyArray<Entry>): number =>
  content.length === 0
    ? 0
    : 1 + Math.max(...content.map((entry) => depthOf(entry.children)))

/** `count` contents from the seeded generator that really reach a third level.
 * */
export const sampleThree = (
  seed: number,
  count: number,
): ReadonlyArray<ReadonlyArray<Entry>> => {
  const next = generator(seed)
  const sample: Array<ReadonlyArray<Entry>> = []
  while (sample.length < count) {
    const content = randomContent(next, 3)
    if (depthOf(content) >= 3) sample.push(content)
  }
  return sample
}

/** The paths of the directories at the second level, which become tokens for a
 * three-level tree. */
export const secondLevelDirectories = (
  content: ReadonlyArray<Entry>,
): ReadonlyArray<string> =>
  content.flatMap((entry) =>
    entry.children
      .filter((child) => child.kind === "directory")
      .map((child) => `${entry.name}/${child.name}`),
  )

/** Builds `content` under `directory` on disk; FIFOs are listed for one mkfifo
 * call later. */
export const build = (
  directory: string,
  content: ReadonlyArray<Entry>,
  root: string,
  outside: string,
  fifos: Array<string>,
) => {
  for (const entry of content) {
    const path = `${directory}/${entry.name}`
    if (entry.kind === "file") writeFileSync(path, "")
    if (entry.kind === "fifo") fifos.push(path)
    if (entry.kind === "link-inside") symlinkSync(root, path)
    if (entry.kind === "link-outside") symlinkSync(outside, path)
    if (entry.kind === "directory") {
      mkdirSync(path)
      build(path, entry.children, root, outside, fifos)
    }
  }
}

/** Makes every FIFO: one with mkfifo, and the rest as hard links to it. */
export const makeFifos = (base: string, fifos: ReadonlyArray<string>) => {
  const original = `${base}/fifo`
  expect(spawnSync("mkfifo", [original], { encoding: "utf8" }).status).toBe(0)
  for (const path of fifos) linkSync(original, path)
}

const plainByTokens = new Map<string, ReadonlyArray<string>>()

/** The distinct arguments of one to four `tokens` that the text checks pass on:
 * plain, no leading dash. */
export const plainOf = (
  tokens: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const key = tokens.join(" ")
  const known = plainByTokens.get(key)
  if (known !== undefined) return known
  const plain = [...new Set(sequences(tokens, 4, ""))].filter(
    (argument) =>
      !argument.startsWith("-") &&
      argument.split("/").every(oraclePlainComponent),
  )
  plainByTokens.set(key, plain)
  return plain
}

export {
  accepted,
  baseTokens,
  segmentForms,
  type Entry,
  sequences,
  oraclePlainComponent,
  oracleText,
  oracleTree,
  oracleDisk,
} from "./test-paths-oracle-checks.ts"
