// A path with every symbolic link resolved (batch review B05), for paths
// that may not exist yet: the nearest ancestor that exists is resolved
// with `realpath`, and the components below it are appended as given.
// An entry that exists but cannot be resolved, such as a dangling link or
// an unsearchable directory, is a failure, never treated as absent. The
// path must be absolute and normalized; the configuration decoder
// refuses `.`, `..` and doubled or trailing slashes.
import { Effect, Predicate, Ref, String } from "effect"
import { constVoid } from "effect/Function"
import { lstatSync, realpathSync } from "node:fs"
import { basename, dirname } from "node:path"
import { PathUnreadable } from "../domain/worktree-errors.ts"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** The root directory, which always exists. */
const root = "/"

/** The ancestor being inspected and suffix below it, with its leading slash. */
interface Ancestor {
  readonly path: string
  readonly suffix: string
  readonly found: boolean
}

/** The two observations made while resolving the nearest existing ancestor. */
export interface CanonicalReads {
  /** Inspects the entry without following a link. */
  readonly exists: (path: string) => Effect.Effect<boolean, PathUnreadable>
  /** Resolves the existing ancestor through its links. */
  readonly resolve: (path: string) => Effect.Effect<string, PathUnreadable>
}

/**
 * `path` canonical: its nearest existing ancestor (itself, if it exists)
 * resolved, then the rest. Fails with {@link PathUnreadable} when an
 * existing entry cannot be resolved or inspected.
 */
export const canonicalPathOf = (
  path: string,
): Effect.Effect<string, PathUnreadable> =>
  canonicalPathWith({ exists: entryExists, resolve: resolved })(path)

/** Resolves a path using the supplied ancestor inspection and realpath. */
export const canonicalPathWith = (reads: CanonicalReads) => (path: string) =>
  Effect.gen(function* () {
    const current = yield* Ref.make<Ancestor>({
      path,
      suffix: String.empty,
      found: false,
    })
    yield* Effect.whileLoop({
      while: () => !Ref.getUnsafe(current).found,
      body: () => ancestorStep(reads, current),
      step: constVoid,
    })
    const ancestor = yield* Ref.get(current)
    return joinedWith(ancestor.suffix)(yield* reads.resolve(ancestor.path))
  })

/** Checks one ancestor, retaining the components that were absent. */
const ancestorStep = (reads: CanonicalReads, current: Ref.Ref<Ancestor>) =>
  Effect.gen(function* () {
    const ancestor = yield* Ref.get(current)
    const exists = yield* reads.exists(ancestor.path)
    yield* Ref.set(
      current,
      exists || ancestor.path === root
        ? { ...ancestor, found: true }
        : parentOf(ancestor),
    )
  })

/** Moves one level up and prepends the absent component. */
const parentOf = (ancestor: Ancestor): Ancestor => ({
  path: dirname(ancestor.path),
  suffix: `/${basename(ancestor.path)}${ancestor.suffix}`,
  found: false,
})

/** The parent's canonical path joined with the absent suffix. */
const joinedWith = (suffix: string) => (parent: string) =>
  String.isEmpty(suffix)
    ? parent
    : `${parent === root ? String.empty : parent}${suffix}`

/**
 * Whether anything, a dangling link included, is at `path`; fails on any error
 * but ENOENT.
 */
const entryExists = (path: string): Effect.Effect<boolean, PathUnreadable> =>
  Effect.catch(
    Effect.try({
      try: () => Predicate.isNotNullish(lstatSync(path)),
      catch: (cause) => cause,
    }),
    (cause) =>
      isMissing(cause)
        ? Effect.succeed(false)
        : Effect.fail(unreadable(path, cause)),
  )

/** `realpath` of an existing entry. */
const resolved = (path: string) =>
  Effect.try({
    try: () => realpathSync(path),
    catch: (cause) => unreadable(path, cause),
  })

/** Whether a thrown value is the report that nothing is at the path. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === "ENOENT"

/** A thrown value as the typed failure for `path`. */
const unreadable = (path: string, cause: unknown) =>
  new PathUnreadable({
    path,
    reason:
      Predicate.hasProperty(cause, "message") &&
      Predicate.isString(cause.message)
        ? cause.message
        : unknownReason,
  })
