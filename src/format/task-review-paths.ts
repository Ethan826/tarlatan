import { Array as Arr, Chunk, Option, Order, String, pipe } from "effect"
import {
  hasProtectedComponent,
  isProtectedName,
} from "../domain/protected-names.ts"

/** Recorded worktree root and tl's captured HOME (dogfood-47 ruling 1). */
export interface TaskPathLocation {
  readonly worktreeRoot: string
  readonly home: Option.Option<string>
}

/** Cited paths for the reviewer to judge, in their task spelling. */
export interface TaskPathChecks {
  readonly outside: ReadonlyArray<string>
  readonly protected: ReadonlyArray<string>
}

const tokenSeparator = /[\s`"'()<>[\],]+/
const trailingPunctuation = /[.:;]$/
const lineSuffix = /:\d+(?:-\d+)?$/
const urlScheme = /^[A-Za-z]+:\/\//
const separator = "/"
const homePrefix = "~/"

/**
 * Scan the task and ruling texts for path candidates (dogfood-47).
 * Only absolute and home-relative paths can be outside. Both lists keep
 * the cleaned spelling and are sorted without duplicates. No IO is needed.
 */
export const classifyTaskPaths = (
  texts: ReadonlyArray<string>,
  location: TaskPathLocation,
): TaskPathChecks => {
  const candidates = Arr.dedupeAdjacent(
    Arr.sort(Arr.flatMap(texts, candidatesIn), Order.String),
  )
  const root = normalizedAbsolute(location.worktreeRoot)
  return {
    outside: Arr.filter(candidates, outsideOf(root, location.home)),
    protected: Arr.filter(candidates, hasProtectedComponent),
  }
}

const candidatesIn = (source: string): ReadonlyArray<string> =>
  Arr.filter(Arr.map(String.split(source, tokenSeparator), cleaned), isPath)

/** Drop sentence punctuation and source line references. */
const cleaned = (token: string): string =>
  pipe(
    token,
    String.replace(trailingPunctuation, String.empty),
    String.replace(lineSuffix, String.empty),
  )

/** URLs and named-user home paths are excluded from the scan. */
const isPath = (token: string): boolean =>
  !urlScheme.test(token) &&
  (!String.startsWith("~")(token) || String.startsWith(homePrefix)(token)) &&
  (String.includes(separator)(token) || isProtectedName(token))

/** Compare normalized absolute paths, expanding only tl's own HOME. */
const outsideOf =
  (root: string, home: Option.Option<string>) =>
  (candidate: string): boolean => {
    if (String.startsWith(separator)(candidate)) {
      return outsideAbsolute(root, candidate)
    }
    if (String.startsWith(homePrefix)(candidate)) {
      const outsideHome = (value: string) =>
        outsideAbsolute(root, `${value}${String.slice(1)(candidate)}`)
      return Option.match(home, {
        onNone: () => true,
        onSome: outsideHome,
      })
    }
    return false
  }

/** A component boundary matters even for a sibling sharing the prefix. */
const outsideAbsolute = (root: string, candidate: string): boolean => {
  const path = normalizedAbsolute(candidate)
  return (
    root !== separator &&
    path !== root &&
    !String.startsWith(`${root}${separator}`)(path)
  )
}

/** Lexically normalize an absolute path, clamping parent steps at root. */
const normalizedAbsolute = (path: string): string =>
  String.ReducerConcat.combineAll([
    separator,
    Chunk.join(
      Arr.reduce(String.split(path, separator), Chunk.empty<string>(), addPart),
      separator,
    ),
  ])

/** Keep a stack of components so long citations need no recursive walk. */
const addPart = (parts: Chunk.Chunk<string>, part: string) => {
  if (String.isEmpty(part) || part === ".") return parts
  if (part === "..") return Chunk.dropRight(parts, 1)
  return Chunk.append(parts, part)
}
