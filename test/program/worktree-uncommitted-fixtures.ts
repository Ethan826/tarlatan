// Shared steps of the uncommitted-worktree tests: a home, the checked head, the
// creation base, an identity and the digest of a manifest.
// Split from worktree-uncommitted.test.ts; its full header is in
// worktree-uncommitted-observation.test.ts.
import { TextEncoder } from "node:util"
import { Revision } from "../../src/domain/ids.ts"
import { WorktreeUncommitted } from "../../src/domain/task-review-events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"

export const home = "/tmp/empty-git-home"

export const checkedHead = Revision.make("c".repeat(40))

export const creationBase = Revision.make("b".repeat(40))

export const identity = {
  path: "/work/tree",
  gitDir: "/repo/.git/worktrees/tree",
  commonDir: "/repo/.git",
  base: creationBase,
}

export const encoder = new TextEncoder()

/** The digest a dirty worktree records for the manifest text `manifest`. */
export const digestOfManifest = (manifest: string) =>
  new WorktreeUncommitted({
    changesSha256: Sha256.make(sha256Of(encoder.encode(manifest))),
  })
