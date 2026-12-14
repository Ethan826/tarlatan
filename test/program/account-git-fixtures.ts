// Real trees for `tl account`'s git read tests (dogfood-40b1 ruling 4):
// each tree made in a disposable repository from the files a test names,
// through git's own index, so a path may hold any text git accepts,
// both Unicode forms of one name among them.
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"

/** One entry of a tree: its mode and its contents. */
export interface Made {
  readonly mode: "100644" | "100755"
  readonly text: string
}

/** A regular file holding `text`. */
export const plain = (text: string): Made => ({ mode: "100644", text })

/** An executable file holding `text`. */
export const runnable = (text: string): Made => ({ mode: "100755", text })

/** Turns off macOS's folding of decomposed names in git's arguments. */
export const keepNames = (repo: string) =>
  git(repo, "config", "core.precomposeUnicode", "false")

/** Writes `text` as a blob through a file in the git directory. */
const written = (repo: string, text: string) =>
  Effect.andThen(
    Effect.sync(() => {
      writeFileSync(`${repo}/.git/blob-source`, text)
    }),
    git(repo, "hash-object", "-w", `${repo}/.git/blob-source`),
  )

/** The tree of exactly `files`, built in a fresh index. */
export const treeOf = (repo: string, files: Readonly<Record<string, Made>>) =>
  Effect.gen(function* () {
    yield* git(repo, "read-tree", "--empty")
    for (const [path, made] of Object.entries(files)) {
      const id = yield* written(repo, made.text)
      yield* git(
        repo,
        "update-index",
        "--add",
        "--cacheinfo",
        `${made.mode},${id},${path}`,
      )
    }
    return yield* git(repo, "write-tree")
  })

/** A gitlink to `commit` at `path` beside `files`. */
export const treeWithGitlink = (
  repo: string,
  files: Readonly<Record<string, Made>>,
  path: string,
) =>
  Effect.gen(function* () {
    const commit = yield* git(repo, "rev-parse", "HEAD")
    yield* treeOf(repo, files)
    yield* git(
      repo,
      "update-index",
      "--add",
      "--cacheinfo",
      `160000,${commit},${path}`,
    )
    return yield* git(repo, "write-tree")
  })
