// `tl account --to <rev>` accepts only a full commit id (owner ruling R7,
// gate mxnuzell-xkvex0 F1 and F5; new behavior, replacing review
// mxncve6r-hqjbjs F1's spelling guard), over a made-up git that would
// resolve each revision: a branch name, `HEAD`, `landing@{upstream}`, an
// abbreviated id, an uppercase id, an empty revision and one read as an
// option are each refused with `LandingRefused` before any git command
// runs; a full id is resolved, its peel and its parent asked of git.
// Counterexamples: `landing@{upstream}` resolved in the common directory,
// where another worktree's upstream may differ; an abbreviated id passed
// to git.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  type Landing,
  LandingRefused,
} from "../../src/domain/account-landing.ts"
import { Revision } from "../../src/domain/ids.ts"
import { notAFullCommitId } from "../../src/features/account-revision.ts"
import { constructedFiles } from "./account-copy-fixtures.ts"
import { justifiedOver, landingGit } from "./account-justify-run.ts"
import { constructed, repository } from "./account-trees.ts"

/** A commit each revision would resolve to, were git asked. */
const commit = Revision.make("f".repeat(40))

/** The revisions that are not a full commit id. */
const notFull = [
  "landing",
  "HEAD",
  "landing@{upstream}",
  "fffffff",
  "F".repeat(40),
  "",
  "-x",
]

/** The commit a landing names. */
const revisionOf = (landing: Landing) => landing.revision

/** The `rev-parse` of `spec`. */
const revParse = (spec: string) => ["rev-parse", "--verify", "--quiet", spec]

describe("tl account --to and revisions other than a full commit id", () => {
  it.effect("refuses each before git is asked", () =>
    Effect.gen(function* () {
      for (const revision of notFull) {
        const made = landingGit(repository, {
          [revision]: commit,
          [`${revision}^{commit}`]: commit,
          [`${commit}^{commit}`]: commit,
        })
        const refused = yield* Effect.flip(
          justifiedOver(constructed, repository, constructedFiles, {
            git: made.git,
            to: revision,
          }),
        )
        expect(refused).toEqual(
          new LandingRefused({ revision, reason: notAFullCommitId }),
        )
        expect([revision, made.calls]).toEqual([revision, []])
      }
    }),
  )

  it.effect("resolves a full commit id through git", () =>
    Effect.gen(function* () {
      const made = landingGit(repository, { [`${commit}^{commit}`]: commit })
      const { built } = yield* justifiedOver(
        constructed,
        repository,
        constructedFiles,
        { git: made.git, to: commit },
      )
      expect(Option.map(built.landing, revisionOf)).toEqual(Option.some(commit))
      expect(made.calls.slice(0, 2)).toEqual([
        revParse(`${commit}^{commit}`),
        revParse(`${commit}^1^{commit}`),
      ])
    }),
  )
})
