// A launch's temporary directory (dogfood-11 rulings 3 and 8; dogfood-33
// ruling 2): made fresh with mkdtemp(3), mode 0700, with the device and
// inode it was made with, and removed again when setting it up fails
// after `mkdtemp`, so a failed creation leaves nothing behind. The Codex
// reviewer's home is made inside it (owner ruling R2).
import { Effect } from "effect"
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
} from "node:fs"
import { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import { fileCall } from "./file-call.ts"
import { exactIdentity } from "./launch-entry-identity.ts"

/**
 * A launch's temporary directory as made: its path and the exact device and
 * inode it was made with (ruling 8; finding F1).
 */
export interface MadeDirectory {
  readonly path: string
  readonly device: bigint
  readonly inode: bigint
}

/**
 * The file calls a temporary directory is made with; tests substitute
 * calls that fail after `mkdtemp` (dogfood-33 ruling 2, F5).
 */
export interface DirectoryCalls {
  /** mkdtemp(3): makes `<prefix><unique>` and returns its path. */
  readonly mkdtemp: (prefix: string) => string
  /** chmod(2). */
  readonly chmod: (path: string, mode: number) => void
  /** lstat(2) with exact 64-bit device and inode. */
  readonly lstat: (path: string) => {
    readonly dev: bigint
    readonly ino: bigint
  }
  /**
   * rmdir(2): removes the directory just made, which nothing should have
   * written to, as no client has started. It removes an empty directory
   * only, so content found there is kept and the removal fails, which the
   * two-cause error then reports (review F7).
   */
  readonly rmdir: (path: string) => void
}

/** The temporary directory's mode: its owner only (ruling 3). */
const privateDirectoryMode = 0o700

/** The disk's directory calls. */
export const diskDirectoryCalls: DirectoryCalls = {
  mkdtemp: (prefix) => mkdtempSync(prefix),
  chmod: (path, mode) => {
    chmodSync(path, mode)
  },
  lstat: (path) => lstatSync(path, exactIdentity),
  rmdir: (path) => {
    rmdirSync(path)
  },
}

/**
 * {@link makeTemporaryDirectory} over `calls`. Once `mkdtemp` has made the
 * directory, a failed `chmod` or `lstat` removes the empty directory
 * before failing with {@link TestLaunchFilesFailed} naming the made path
 * and the cause; when that removal fails too, the reason names both causes
 * (dogfood-33 ruling 2, F5). A failed `mkdtemp` names `<root>/<prefix>`,
 * as nothing was made.
 */
export const makeTemporaryDirectoryWith =
  (calls: DirectoryCalls) =>
  (
    root: string,
    prefix: string,
  ): Effect.Effect<MadeDirectory, TestLaunchFilesFailed> =>
    Effect.flatMap(
      fileCall(`${root}/${prefix}`, () => calls.mkdtemp(`${root}/${prefix}`)),
      (path) =>
        Effect.catch(identified(calls, path), (failed) =>
          removedAfter(calls, path, failed),
        ),
    )

/**
 * Makes a fresh directory named `<prefix><unique>` in `root` with mode
 * 0700, set again so the umask cannot change it, and reads its device and
 * inode for the check before removal (rulings 3 and 8). `root` must be a
 * real path, so the result is one. Fails with {@link TestLaunchFilesFailed},
 * removing what it made (see {@link makeTemporaryDirectoryWith}).
 */
export const makeTemporaryDirectory =
  makeTemporaryDirectoryWith(diskDirectoryCalls)

/**
 * Makes the directory `path`, which must not exist, with mode 0700, set
 * again so the umask cannot change it: the Codex reviewer's home inside
 * its temporary directory (owner ruling R2). Fails with
 * {@link TestLaunchFilesFailed} naming `path`; what the temporary
 * directory's release removes, it removes with it.
 */
export const makePrivateDirectory = (
  path: string,
): Effect.Effect<void, TestLaunchFilesFailed> =>
  fileCall(path, () => {
    mkdirSync(path, privateDirectoryMode)
    chmodSync(path, privateDirectoryMode)
  })

/** The made directory at `path` at mode 0700, with its device and inode. */
const identified = (calls: DirectoryCalls, path: string) =>
  fileCall(path, () => {
    calls.chmod(path, privateDirectoryMode)
    const made = calls.lstat(path)
    return { path, device: made.dev, inode: made.ino }
  })

/**
 * Removes the empty directory `path` after `failed`, then fails with
 * `failed`, or, when the removal fails too, with both causes at `path`.
 */
const removedAfter = (
  calls: DirectoryCalls,
  path: string,
  failed: TestLaunchFilesFailed,
) =>
  Effect.andThen(
    Effect.catch(removal(calls, path), (removing) =>
      Effect.fail(bothCauses(path, failed, removing)),
    ),
    Effect.fail(failed),
  )

/** Removes the directory just made at `path`. */
const removal = (calls: DirectoryCalls, path: string) =>
  fileCall(path, () => {
    calls.rmdir(path)
  })

/** The failure at `path` naming the step's cause and the removal's. */
const bothCauses = (
  path: string,
  failed: TestLaunchFilesFailed,
  removing: TestLaunchFilesFailed,
): TestLaunchFilesFailed =>
  new TestLaunchFilesFailed({
    path,
    reason: `${failed.reason}; removing it failed too: ${removing.reason}`,
  })
