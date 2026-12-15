// `tl account --to <rev>` in Program (dogfood-40b2 ruling 4; new
// behavior), over a made-up git: the commit id is verified as a commit
// before any link is read, and its first parent named; the commit's own
// diff, `parent..commit`, is read only after the session's and compared:
// on a branch that moved, the paths another commit changed are not blamed,
// a path the commit added is marked, and a path both changed to other
// content is marked. A full id that names no object, a tree's id and a
// tag's id are refused with `LandingRefused` (owner ruling R7: the id must
// name a commit itself); a commit with no parent, and an account whose
// walk stopped, are "landing not compared", incomplete, exit 3, and the
// commit's diff is never read. Changed for R7: the revision was the branch
// `main`, and is now the landed commit's id. Counterexamples: other
// commits blamed; whole trees compared; a comparison on an unverified
// tree; a tree or a tag taken for a commit.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  LandingCompared,
  LandingNotCompared,
  LandingRefused,
} from "../../src/domain/account-landing.ts"
import type { Account } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import {
  accountPrinted,
  incompleteAccountStatus,
} from "../../src/facade/cli-print.ts"
import { noParent, unverifiedTree } from "../../src/features/account-landing.ts"
import { accountArgs } from "../../src/program/account-git.ts"
import {
  accountSession,
  backUpRequested,
} from "../features/account-fixtures.ts"
import { constructedFiles } from "./account-copy-fixtures.ts"
import { blob, file } from "./account-fake-git.ts"
import { justifiedOver, landingGit } from "./account-justify-run.ts"
import { constructed, implemented, repository, trees } from "./account-trees.ts"

/** Another's commit the branch moved to after the session's base. */
const parent = Revision.make("e".repeat(40))

/** The landed commit, on top of `parent`. */
const landed = Revision.make("f".repeat(40))

/** The parent's files: the base's, and another's file. */
const parentFiles = { "a.txt": file("a"), "other.txt": file("9") }

/**
 * The made-up repository with the two commits: the landed one holds the
 * session's final files, c.txt with other content, and extra.txt.
 */
const withCommits = {
  ...repository,
  [parent]: parentFiles,
  [landed]: {
    ...parentFiles,
    "a.txt": file("4"),
    "b.txt": file("5"),
    "c.txt": file("7"),
    "extra.txt": file("8"),
    "review.txt": file("3"),
    "wip.txt": file("1"),
  },
}

/** The landed commit, peeled to itself. */
const peeledToItself = { [`${landed}^{commit}`]: landed }

/** What `rev-parse` resolves: the landed commit peeled, and its parent. */
const resolving = {
  ...peeledToItself,
  [`${landed}^1^{commit}`]: parent,
}

/** A tree's id, which peels to no commit. */
const aTree = Revision.make("d".repeat(40))

/** An annotated tag's id, which peels to the landed commit. */
const aTag = Revision.make("c".repeat(40))

/** A session whose walk stops at a back-up, so it has no final tree. */
const stopped = [...implemented, backUpRequested(1, trees.open)]

/** The landings not compared: the log, what git resolves, and why. */
const notComparedCases = [
  [constructed, peeledToItself, noParent],
  [stopped, resolving, unverifiedTree],
] as const

/** The landing printed as Markdown, with its status. */
const printedOf = (built: Account) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json: false }),
    Effect.succeed(built),
  )

/** The `rev-parse` of `spec`. */
const revParse = (spec: string) => ["rev-parse", "--verify", "--quiet", spec]

describe("tl account --to in Program", () => {
  it.effect("blames only the landed commit's own paths", () =>
    Effect.gen(function* () {
      const made = landingGit(withCommits, resolving)
      const { built } = yield* justifiedOver(
        constructed,
        withCommits,
        constructedFiles,
        { git: made.git, to: landed },
      )
      expect(built.landing).toEqual(
        Option.some(
          new LandingCompared({
            revision: landed,
            paths: [
              {
                path: "c.txt",
                landed: { mode: "100644", id: blob("7") },
                session: Option.some({ mode: "100644", id: blob("6") }),
              },
              {
                path: "extra.txt",
                landed: { mode: "100644", id: blob("8") },
                session: Option.none(),
              },
            ],
          }),
        ),
      )
      expect(built.complete).toBe(true)
      expect(made.calls.slice(0, 2)).toEqual([
        revParse(`${landed}^{commit}`),
        revParse(`${landed}^1^{commit}`),
      ])
      expect(made.calls.slice(-3)).toEqual([
        accountArgs.present(parent),
        accountArgs.present(landed),
        accountArgs.changes(parent, landed),
      ])
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(0)
      expect(printed.text).toContain(
        `## Landing\n\n- Commit: ${landed}\n- \`c.txt\`: landed, not in ` +
          `the session; the commit left 100644 ${blob("7")}, the session ` +
          `left 100644 ${blob("6")}\n- \`extra.txt\`: landed, not in the ` +
          `session; the commit left 100644 ${blob("8")}, the session did ` +
          "not change it",
      )
    }),
  )

  // Changed for owner ruling R7: the refused revisions were "nope", "-x"
  // and "", which are now refused before git as not full ids (see
  // account-landing-worktree.test.ts); here each is a full id git asks
  // about. A tree's id peels to no commit; a tag's peels to another id, so
  // it does not name a commit itself (it replaces review mxnbusg2-bevhyn
  // F7's search case, which R7 refuses before git). Counterexample: a tree
  // or a tag taken for the commit.
  it.effect("refuses a full id that names no commit itself", () =>
    Effect.gen(function* () {
      const missing = Revision.make("1".repeat(40))
      for (const revision of [missing, aTree, aTag]) {
        const made = landingGit(withCommits, {
          ...resolving,
          [`${aTag}^{commit}`]: landed,
        })
        const refused = yield* Effect.flip(
          justifiedOver(constructed, withCommits, constructedFiles, {
            git: made.git,
            to: revision,
          }),
        )
        expect(refused).toEqual(
          new LandingRefused({
            revision,
            reason: "it does not resolve to a commit",
          }),
        )
        expect(made.calls).toEqual([revParse(`${revision}^{commit}`)])
      }
    }),
  )

  it.effect("compares no root commit and no unverified tree", () =>
    Effect.gen(function* () {
      for (const [events, table, detail] of notComparedCases) {
        const made = landingGit(withCommits, table)
        const { built } = yield* justifiedOver(
          events,
          withCommits,
          constructedFiles,
          { git: made.git, to: landed },
        )
        expect(built.landing).toEqual(
          Option.some(new LandingNotCompared({ revision: landed, detail })),
        )
        expect(built.complete).toBe(false)
        expect(made.calls).not.toContainEqual(
          accountArgs.changes(parent, landed),
        )
        const printed = yield* printedOf(built)
        expect(printed.status).toBe(incompleteAccountStatus)
        expect(printed.text).toContain(`- landing not compared: ${detail}`)
      }
    }),
  )
})
