// Dogfood-33 ruling 1, in Format: the Codex review's inline permission
// profile is rendered as three `-c` pairs, written out here byte for byte,
// and refused with `ProfilePathUnsafe` naming the offending path for a
// path that is not plain and absolute, and for a temporary directory that
// lies in or holds the worktree, either git directory or the Codex home,
// in a different letter case, through a link alias (the real path's text
// differs, identity matches) and by identity alone. A sibling sharing a
// prefix is allowed. Counterexamples: the worktree granted write; overlap
// checked one way only; a task review checked against the worktree alone.
// New behavior; at the base (fe5c0d1) the module does not exist.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs"
import { tmpdir } from "node:os"
import type { IdentityLookup } from "../../src/domain/path-containment.ts"
import { ProfilePathUnsafe } from "../../src/format/claude-settings.ts"
import {
  codexReviewPermissions,
  type ReviewPermissionsInput,
} from "../../src/format/codex-review-permissions.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"

/** The recorded identity of a worktree under `/w`. */
const identity = {
  path: "/w/tree",
  gitDir: "/w/main/.git/worktrees/tree",
  commonDir: "/w/main/.git",
}

/** The reviewer's Codex home. */
const codexHome = "/s/codex-home/codex"

/** A lookup that finds nothing, so only text decides. */
const noIdentity: IdentityLookup = () => Option.none()

/** The input with `tmpDir` and `identityOf`. */
const inputWith = (
  tmpDir: string,
  identityOf: IdentityLookup = noIdentity,
): ReviewPermissionsInput => ({ identity, codexHome, tmpDir, identityOf })

/** The refusal naming `path`. */
const refusedAt = (path: string) => Result.fail(new ProfilePathUnsafe({ path }))

describe("codexReviewPermissions renders (ruling 1)", () => {
  it("the three -c pairs, byte for byte", () => {
    expect(codexReviewPermissions(inputWith("/t/s.op.abc"))).toEqual(
      Result.succeed([
        "-c",
        'default_permissions="tl-review"',
        "-c",
        "permissions.tl-review.filesystem=" +
          '{":root"="read","/s/codex-home/codex"="deny",' +
          '"/t/s.op.abc"="write"}',
        "-c",
        "permissions.tl-review.network.enabled=false",
      ]),
    )
  })

  it("never grants write to the worktree", () => {
    const rendered = Result.getOrElse(
      codexReviewPermissions(inputWith("/t/s.op.abc")),
      () => [],
    )
    expect(rendered.join(" ")).not.toContain('"/w/tree"="write"')
    expect(rendered.join(" ")).not.toContain("--sandbox")
  })

  it("allows a sibling that only shares a prefix", () => {
    expect(
      Result.isSuccess(codexReviewPermissions(inputWith("/w/tree-x"))),
    ).toBe(true)
    expect(
      Result.isSuccess(
        codexReviewPermissions(inputWith("/s/codex-home/codex-x")),
      ),
    ).toBe(true)
  })
})

describe("codexReviewPermissions refuses by text (ruling 1)", () => {
  it("a relative or malformed temporary directory", () => {
    expect(codexReviewPermissions(inputWith("t/s.op"))).toEqual(
      refusedAt("t/s.op"),
    )
    expect(codexReviewPermissions(inputWith("/t/a b"))).toEqual(
      refusedAt("/t/a b"),
    )
    expect(codexReviewPermissions(inputWith("/t/../x"))).toEqual(
      refusedAt("/t/../x"),
    )
  })

  it("a malformed Codex home or recorded identity", () => {
    expect(
      codexReviewPermissions({ ...inputWith("/t/x"), codexHome: "c" }),
    ).toEqual(refusedAt("c"))
    expect(
      codexReviewPermissions({
        ...inputWith("/t/x"),
        identity: { ...identity, commonDir: "/w/a*b" },
      }),
    ).toEqual(refusedAt("/w/a*b"))
  })

  it.each([
    ["inside the worktree", "/W/TREE/tmp"],
    ["inside the git directory", "/w/main/.GIT/worktrees/tree/tmp"],
    ["inside the common directory", "/W/Main/.git/objects/tmp"],
    ["inside the Codex home", "/S/codex-home/CODEX/tmp"],
    ["holding the worktree", "/W"],
    ["holding the git directory", "/w/MAIN/.git/worktrees"],
    ["holding the common directory", "/w/Main"],
    ["holding the Codex home", "/S/Codex-Home"],
    ["equal to the worktree", "/w/Tree"],
  ])("a temporary directory %s, in another letter case", (_name, tmp) => {
    expect(codexReviewPermissions(inputWith(tmp))).toEqual(refusedAt(tmp))
  })
})

describe("codexReviewPermissions refuses by identity (ruling 1, F2)", () => {
  it("a protected path that is the temporary directory by identity", () => {
    const sameAsTree: IdentityLookup = (path) =>
      path === "/w/tree" || path === "/elsewhere/alias"
        ? Option.some({ device: 1n, inode: 7n })
        : Option.none()
    expect(
      codexReviewPermissions(inputWith("/elsewhere/alias", sameAsTree)),
    ).toEqual(refusedAt("/elsewhere/alias"))
  })

  it("a directory whose ancestor is the Codex home by identity", () => {
    const homeAlias: IdentityLookup = (path) =>
      path === codexHome || path === "/alias"
        ? Option.some({ device: 2n, inode: 9n })
        : Option.none()
    expect(codexReviewPermissions(inputWith("/alias/tmp", homeAlias))).toEqual(
      refusedAt("/alias/tmp"),
    )
  })

  it("a protected path inside the temporary directory by identity", () => {
    const holdsGitDir: IdentityLookup = (path) =>
      path === "/t/holder" || path === "/w/main"
        ? Option.some({ device: 3n, inode: 4n })
        : Option.none()
    expect(codexReviewPermissions(inputWith("/t/holder", holdsGitDir))).toEqual(
      refusedAt("/t/holder"),
    )
  })

  it.effect("a protected path reached through a symlink alias on disk", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tl-alias-`))),
      (root) =>
        Effect.sync(() => {
          mkdirSync(`${root}/home`)
          mkdirSync(`${root}/home/codex`)
          symlinkSync(`${root}/home`, `${root}/alias`)
          const real = realpathSync(`${root}/alias`)
          expect(real).not.toBe(`${root}/alias`)
          const input: ReviewPermissionsInput = {
            identity,
            codexHome: `${root}/home/codex`,
            tmpDir: `${real}/codex/tmp`,
            identityOf: diskIdentity,
          }
          expect(codexReviewPermissions(input)).toEqual(
            refusedAt(`${real}/codex/tmp`),
          )
        }),
      (root) =>
        Effect.sync(() => {
          rmSync(root, { recursive: true, force: true })
        }),
    ),
  )

  it.effect("a firmlink-like second spelling, by identity on disk", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tl-alias-`))),
      (root) =>
        Effect.sync(() => {
          mkdirSync(`${root}/home`)
          mkdirSync(`${root}/home/codex`)
          symlinkSync(`${root}/home/codex`, `${root}/link`)
          const spelled: IdentityLookup = (path) =>
            path === `${root}/link`
              ? diskIdentity(`${root}/home/codex`)
              : diskIdentity(path)
          const input: ReviewPermissionsInput = {
            identity,
            codexHome: `${root}/home/codex`,
            tmpDir: `${root}/link/tmp`,
            identityOf: spelled,
          }
          expect(codexReviewPermissions(input)).toEqual(
            refusedAt(`${root}/link/tmp`),
          )
        }),
      (root) =>
        Effect.sync(() => {
          rmSync(root, { recursive: true, force: true })
        }),
    ),
  )
})
