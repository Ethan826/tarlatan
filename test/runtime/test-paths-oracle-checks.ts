// The path oracle's inputs and its three references, split from
// test-paths-oracle.ts: the tokens, pattern forms and tree models it
// enumerates, and the hand-written reasons for refusing an argument on its
// text, in a tree's model and on disk.

import { lstatSync, realpathSync } from "node:fs"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"

/** What an oracle says of an input it does not refuse. */
export const accepted = "accepted"

/** The tokens arguments are built from, which include the tree's names. */
export const baseTokens = ["a", ".", "..", "/", "-", "t", ".test"]

/** The names of a directory's first and second entries. */
export const entryNames = ["a", ".test"]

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

/** An entry's kind: a regular file, a directory, a FIFO, a link to the tree's
 * root or one outside. */
type Kind = "file" | "directory" | "fifo" | "link-inside" | "link-outside"

export const kinds: ReadonlyArray<Kind> = [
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

/** Whether every character of a component is allowed, and it is not `.` or
 * `..`. */
export const oraclePlainComponent = (component: string): boolean => {
  if (component.length === 0 || component === "." || component === "..")
    return false
  for (const character of component)
    if (!plainCharacters.includes(character)) return false
  return true
}

/** A segment form as a regular expression written by hand: `*` is any run of
 * characters but `/`, `.` is itself. */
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

/** One pattern segment against one component: a leading `*` never matches a
 * leading dot (dot: false). */
const oracleSegment = (segment: string, component: string): boolean => {
  if (segment.startsWith("*") && component.startsWith(".")) return false
  return (segmentExpressions.get(segment) ?? segmentExpression(segment)).test(
    component,
  )
}

/** The segment the oracle uses for a final `**` that needs at least one
 * component. */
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

/** A pattern's segments against a path's components; `**` is zero or more
 * components that do not begin with a dot. */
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

/** The oracle's reason for refusing a plain path in a tree, read from the
 * tree's model, or "accepted". */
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
