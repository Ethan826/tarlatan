// The check of the configured writable paths: each must lie strictly under a
// cache root, as written and as a real path, by text and by identity.
import { Array as Arr, Option, Result, String, pipe } from "effect"
import {
  WritablePathRefused,
  writableCacheRoots,
} from "../domain/test-commands.ts"
import {
  type FileIdentity,
  type IdentityLookup,
  sameIdentity,
  sameIgnoringCase,
  strictlyUnderByIdentity,
} from "../domain/path-containment.ts"
import { type RealPathLookup, separator } from "./test-launch-paths.ts"

/**
 * The cache roots under the home directory's real path, by text and by
 * identity, and the lookups.
 */
interface RealRoots {
  readonly realRoots: ReadonlyArray<string>
  readonly rootIdentities: ReadonlyArray<FileIdentity>
  readonly realPath: RealPathLookup
  readonly identityOf: IdentityLookup
}

/**
 * Checks the configured `writablePaths` (A2, D4; dogfood-11 ruling 2) and
 * returns their real paths, in order. Each must lie strictly under one of
 * the cache roots under `home` as written, and its real path strictly
 * under the same named roots under the home directory's real path. A
 * root's own real path is never trusted: when `~/.cache` itself is a link
 * to `~/.claude`, a child of it resolves under `~/.claude` and is refused
 * (review finding F2). A root itself, a path whose real path leaves the
 * roots (a link to `~/.claude`), a path outside the roots as written whose
 * real path is inside, and a path with no real path (or a home with none)
 * are each refused with {@link WritablePathRefused}, the first refusal
 * winning. A root itself is recognized ignoring letter case, while lying
 * under a root is judged with case kept, so `~/.CACHE/x` is refused: both
 * directions fail closed (owner's ruling R1, correction 3, finding F1).
 * Text is the first layer only: the real path is accepted only when one
 * of its parents, read with `identityOf`, has the device and inode of a
 * cache root under the home directory's real path, looked at without
 * following a link there, and the real path itself has none of theirs
 * (owner's ruling R2, correction 4, finding F1).
 */
export const checkWritablePaths = (
  paths: ReadonlyArray<string>,
  home: string,
  realPath: RealPathLookup,
  identityOf: IdentityLookup,
): Result.Result<ReadonlyArray<string>, WritablePathRefused> => {
  const roots = rootsUnder(home)
  const realRoots = Option.match(realPath(home), {
    onNone: (): ReadonlyArray<string> => Arr.empty(),
    onSome: rootsUnder,
  })
  const rootIdentities = Arr.getSomes(Arr.map(realRoots, identityOf))
  const checked = (path: string) =>
    checkedWritablePath(path, roots, {
      realRoots,
      rootIdentities,
      realPath,
      identityOf,
    })
  return Result.all(Arr.map(paths, checked))
}

/** The cache roots, by name, under the directory `home`. */
const rootsUnder = (home: string): ReadonlyArray<string> =>
  Arr.map(writableCacheRoots, (root) => `${home}/${root}`)

/** One `writablePaths` entry against the roots as written and as real paths. */
const checkedWritablePath = (
  path: string,
  roots: ReadonlyArray<string>,
  real: RealRoots,
): Result.Result<string, WritablePathRefused> =>
  Arr.some(roots, (root) => sameIgnoringCase(path, root))
    ? Result.fail(
        writableRefused(path, "is a cache root itself, not a path under one"),
      )
    : !Arr.some(roots, (root) => isStrictlyUnder(path, root))
      ? Result.fail(
          writableRefused(
            path,
            String.ReducerConcat.combineAll([
              "does not lie under ~/.cache, ~/Library/Caches or ",
              "~/.bun/install/cache",
            ]),
          ),
        )
      : Option.match(real.realPath(path), {
          onNone: () => Result.fail(writableRefused(path, "has no real path")),
          onSome: (resolved) => realUnderRoots(path, resolved, real),
        })

/**
 * A real path strictly under a root's real path by text, then by identity
 * (owner's ruling R2), or the refusal of the entry `path`.
 */
const realUnderRoots = (
  path: string,
  resolved: string,
  real: RealRoots,
): Result.Result<string, WritablePathRefused> =>
  !Arr.some(real.realRoots, (root) => isStrictlyUnder(resolved, root))
    ? Result.fail(
        writableRefused(
          path,
          String.ReducerConcat.combineAll([
            `has the real path ${resolved}, which does not lie strictly `,
            "under a cache root",
          ]),
        ),
      )
    : Option.match(identityWhy(resolved, real), {
        onNone: () => Result.succeed(resolved),
        onSome: (why) =>
          Result.fail(
            writableRefused(
              path,
              `has the real path ${resolved}, which ${why}`,
            ),
          ),
      })

/**
 * Why a real path fails the allowlist by identity, if it does: it is a
 * cache root itself, or none of its parents is one (owner's ruling R2).
 */
const identityWhy = (
  resolved: string,
  real: RealRoots,
): Option.Option<string> =>
  Option.exists(real.identityOf(resolved), (own) =>
    Arr.some(real.rootIdentities, sameIdentity(own)),
  )
    ? Option.some("is a cache root itself by device and inode")
    : Arr.some(real.rootIdentities, (root) =>
          strictlyUnderByIdentity(real.identityOf, resolved, root),
        )
      ? Option.none()
      : Option.some(
          "does not lie strictly under a cache root by device and inode",
        )

/** The refusal of the `writablePaths` entry `path` for `reason`. */
const writableRefused = (path: string, reason: string) =>
  new WritablePathRefused({ path, reason })

/** Whether `path` lies strictly under the directory `root`. */
const isStrictlyUnder = (path: string, root: string): boolean =>
  pipe(path, String.startsWith(`${root}${separator}`))
