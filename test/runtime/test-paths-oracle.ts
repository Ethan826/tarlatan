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
import {
  linkSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"

/** What an oracle says of an input it does not refuse. */
export const accepted = "accepted"

/** The tokens arguments are built from, which include the tree's names. */
export const baseTokens = ["a", ".", "..", "/", "-", "t", ".test"]

/** The names of a directory's first and second entries. */
const entryNames = ["a", ".test"]

/** The forms of one pattern segment. */
export const segmentForms = [
  "*",
  "**",
  "a",
  ".test",
  "*.test",
  "a.test",
  "*a",
  "a*",
]

/** An entry's kind: a regular file, a directory, a FIFO, a link to the tree's root or one outside. */
type Kind = "file" | "directory" | "fifo" | "link-inside" | "link-outside"
const kinds: ReadonlyArray<Kind> = [
  "file",
  "directory",
  "fifo",
  "link-inside",
  "link-outside",
]

/** One entry of a tree's model. */
export interface Entry {
  readonly name: string
  readonly kind: Kind
  readonly children: ReadonlyArray<Entry>
}

/** Every sequence of one to `most` items of `items`, joined. */
export const sequences = (
  items: ReadonlyArray<string>,
  most: number,
  separator: string,
): ReadonlyArray<string> => {
  const grow = (shorter: ReadonlyArray<ReadonlyArray<string>>) =>
    shorter.flatMap((sequence) => items.map((item) => [...sequence, item]))
  const all: Array<ReadonlyArray<string>> = []
  let level: ReadonlyArray<ReadonlyArray<string>> = items.map((item) => [item])
  for (let length = 1; length <= most; length += 1) {
    all.push(...level)
    level = grow(level)
  }
  return all.map((sequence) => sequence.join(separator))
}

const plainCharacters =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-"

/** Whether every character of a component is allowed, and it is not `.` or `..`. */
export const oraclePlainComponent = (component: string): boolean => {
  if (component.length === 0 || component === "." || component === "..")
    return false
  for (const character of component)
    if (!plainCharacters.includes(character)) return false
  return true
}

/** A segment form as a regular expression written by hand: `*` is any run of characters but `/`, `.` is itself. */
const segmentExpression = (segment: string) =>
  new RegExp(
    `^${segment
      .split("*")
      .map((literal) => literal.replace(/[.]/g, "\\."))
      .join("[^/]*")}$`,
  )

const segmentExpressions = new Map(
  segmentForms.map((form) => [form, segmentExpression(form)]),
)

/** One pattern segment against one component: a leading `*` never matches a leading dot (dot: false). */
const oracleSegment = (segment: string, component: string): boolean => {
  if (segment.startsWith("*") && component.startsWith(".")) return false
  return (segmentExpressions.get(segment) ?? segmentExpression(segment)).test(
    component,
  )
}

/** The segment the oracle uses for a final `**` that needs at least one component. */
const oneOrMore = "**+"

/**
 * A pattern's segments as picomatch 4.0.7 reads them (lib/parse.js, the
 * globstar branch): a run of `**` segments is one. A final `**` matches
 * zero or more components, except after a segment that ends in `*`, such
 * as a final `**` after a `*` or an `a*` segment, where picomatch's
 * `afterStar` case makes it match one or more: the pattern `*` then `**`
 * does not match `x`.
 */
const oracleSegments = (pattern: string): ReadonlyArray<string> => {
  const collapsed = pattern
    .split("/")
    .filter(
      (segment, index, all) => !(segment === "**" && all[index - 1] === "**"),
    )
  const before = collapsed[collapsed.length - 2]
  return collapsed[collapsed.length - 1] === "**" &&
    (before?.endsWith("*") ?? false)
    ? [...collapsed.slice(0, -1), oneOrMore]
    : collapsed
}

/** A pattern's segments against a path's components; `**` is zero or more components that do not begin with a dot. */
const oracleMatch = (
  segments: ReadonlyArray<string>,
  components: ReadonlyArray<string>,
): boolean => {
  const [segment, ...restSegments] = segments
  if (segment === undefined) return components.length === 0
  const [component, ...restComponents] = components
  if (segment === oneOrMore)
    return (
      component !== undefined &&
      !component.startsWith(".") &&
      oracleMatch(["**"], restComponents)
    )
  if (segment === "**") {
    if (oracleMatch(restSegments, components)) return true
    return (
      component !== undefined &&
      !component.startsWith(".") &&
      oracleMatch(segments, restComponents)
    )
  }
  return (
    component !== undefined &&
    oracleSegment(segment, component) &&
    oracleMatch(restSegments, restComponents)
  )
}

/** The oracle's reason for refusing an argument on text, or "accepted". */
export const oracleText = (argument: string, pattern: string): string => {
  if (argument.startsWith("-")) return TestRefusalReasons.LeadingDash
  const components = argument.split("/")
  if (!components.every(oraclePlainComponent))
    return TestRefusalReasons.NotPlainPath
  return oracleMatch(oracleSegments(pattern), components)
    ? accepted
    : TestRefusalReasons.NoPatternMatch
}

/** The oracle's reason for refusing a plain path in a tree, read from the tree's model, or "accepted". */
export const oracleTree = (
  tree: ReadonlyArray<Entry>,
  argument: string,
): string => {
  const components = argument.split("/")
  let level = tree
  for (const [index, component] of components.entries()) {
    const entry = level.find((candidate) => candidate.name === component)
    if (entry === undefined) return TestRefusalReasons.NotRegularFile
    if (entry.kind === "link-inside" || entry.kind === "link-outside")
      return TestRefusalReasons.LinkOnPath
    if (index === components.length - 1)
      return entry.kind === "file"
        ? accepted
        : TestRefusalReasons.NotRegularFile
    if (entry.kind !== "directory") return TestRefusalReasons.NotRegularFile
    level = entry.children
  }
  return TestRefusalReasons.NotRegularFile
}

/**
 * The oracle's reason for refusing a plain path under `root` on disk, or
 * "accepted": lstat of each prefix in turn, then realpath of the regular
 * file found, which must lie strictly inside `root` as given (F10).
 */
export const oracleDisk = (root: string, argument: string): string => {
  const components = argument.split("/")
  let path = root
  for (const [index, component] of components.entries()) {
    path = `${path}/${component}`
    const stats = lstatSync(path, { throwIfNoEntry: false })
    if (stats === undefined) return TestRefusalReasons.NotRegularFile
    if (stats.isSymbolicLink()) return TestRefusalReasons.LinkOnPath
    const wanted =
      index === components.length - 1 ? stats.isFile() : stats.isDirectory()
    if (!wanted) return TestRefusalReasons.NotRegularFile
  }
  return realpathSync(path).startsWith(`${root}/`)
    ? accepted
    : TestRefusalReasons.OutsideWorktree
}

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

/** A small seeded generator (mulberry32), so the sample is the same on every run. */
const generator = (start: number) => {
  let state = start
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A random content `depth` levels deep, each directory with zero to two entries. */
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

/** The depth of a content: 0 when empty, else one more than its deepest directory's. */
const depthOf = (content: ReadonlyArray<Entry>): number =>
  content.length === 0
    ? 0
    : 1 + Math.max(...content.map((entry) => depthOf(entry.children)))

/** `count` contents from the seeded generator that really reach a third level. */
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

/** The paths of the directories at the second level, which become tokens for a three-level tree. */
export const secondLevelDirectories = (
  content: ReadonlyArray<Entry>,
): ReadonlyArray<string> =>
  content.flatMap((entry) =>
    entry.children
      .filter((child) => child.kind === "directory")
      .map((child) => `${entry.name}/${child.name}`),
  )

/** Builds `content` under `directory` on disk; FIFOs are listed for one mkfifo call later. */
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

/** The distinct arguments of one to four `tokens` that the text checks pass on: plain, no leading dash. */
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
