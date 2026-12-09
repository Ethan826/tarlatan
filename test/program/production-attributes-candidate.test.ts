// Attribute files through the production composition. After staging, the
// candidate tree's own `.gitattributes` blobs are judged by the same rule,
// from their contents, before any client gets the candidate; and the
// startup check judges the session's base, or the worktree's HEAD before a
// session, not the base the worktree was created at (batch review B07). A
// HEAD that moved since the session opened refuses the launch (owner
// ruling of 2026-11-23).
// Split from production-attributes.test.ts; its full header is in
// production-attributes.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"
import { commitAttributes } from "./attribute-fixtures.ts"
import { commitFile, markerScript } from "./git-hazard-fixtures.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import { recorded } from "./production-harness-ledger.ts"
import {
  allowing,
  reviewedAfterHandWrite,
  waxwingLine,
  writing,
} from "./production-attributes-fixtures.ts"

// The refused attribute files are written by hand after the implementation's
// end was kept, so `review` reaches the candidate's attribute check with a
// known current tree (dogfood-22 correction finding 10); an implementer that
// writes one leaves no kept end, which production-attributes-end.test.ts
// covers.

const candidateRefused =
  (path: string, content: string, rootLines: ReadonlyArray<string> = []) =>
  () =>
    withLayout((layout) =>
      Effect.gen(function* () {
        allowing(layout, rootLines)
        const run = yield* reviewedAfterHandWrite(layout, path, content)
        expect([run.status, failureTag(run)]).toEqual([
          1,
          "AttributeSourcesRefused",
        ])
        expect(recorded(layout, "codex-launches")).toBeUndefined()
      }),
    )

const editedRootRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* commitAttributes(
        layout.owner,
        ".gitattributes",
        "# no attributes yet\n",
      )
      const run = yield* reviewedAfterHandWrite(
        layout,
        ".gitattributes",
        "# no attributes yet\n*.txt eol=crlf\n",
      )
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "AttributeSourcesRefused",
      ])
      expect(recorded(layout, "codex-launches")).toBeUndefined()
    }),
  )

const candidateFilterNotRun = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* commitFile(layout.owner)
      const marker = `${layout.root}/filter.marker`
      const filter = markerScript(`${layout.root}/filter.sh`, marker, "cat\n")
      yield* git(layout.owner, "config", "filter.mark.clean", filter)
      yield* git(layout.owner, "config", "filter.mark.smudge", filter)
      const run = yield* reviewedAfterHandWrite(
        layout,
        ".gitattributes",
        "* filter=mark\n",
      )
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "AttributeSourcesRefused",
      ])
      expect(existsSync(marker)).toBe(false)
    }),
  )

// Since Codex editing's D2 an implementer that writes the root
// `.gitattributes` makes its attempt `ProtectedPathChanged`, so Waxwing's
// line reaches the tree as the owner's logged change, and `review` judges
// it then.
const waxwingCandidatePasses = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      allowing(layout, [waxwingLine])
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"], {
        env: { FAKE_EDIT: writing("plain.txt", "plain\n") },
      })
      writeFileSync(`${layout.supervisor}/.gitattributes`, `${waxwingLine}\n`)
      yield* succeeded(layout, ["change", "--by", "owner", "--note", "Line."])
      const run = yield* cli(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      expect(run.status).toBe(0)
      expect(recorded(layout, "codex-launches")).toBe("ran\n")
    }),
  )

/**
 * Commits `content` as the supervisor branch's root `.gitattributes`, moving
 * the worktree's HEAD.
 */
const commitInWorktree = (layout: Layout, content: string) =>
  Effect.gen(function* () {
    writeFileSync(`${layout.supervisor}/.gitattributes`, content)
    yield* git(layout.supervisor, "add", ".gitattributes")
    yield* git(layout.supervisor, "commit", "--quiet", "-m", "attributes")
  })

const openJudgesCurrentHead = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      yield* commitInWorktree(layout, "* text\n")
      const run = yield* cli(layout, [
        "session",
        "open",
        "--tranche",
        "t-1",
        "--task",
        layout.taskFile,
      ])
      expect([run.status, failureTag(run)]).toEqual([1, "CommandRefused"])
      const status = yield* succeeded(layout, ["status"])
      expect(status.out.join("\n")).toContain("AttributeSourcesRefused")
    }),
  )

/** The refusal a failed run printed on stderr: its tag and its reasons. */
const PrintedRefusal = Schema.fromJsonString(
  Schema.Struct({ _tag: Schema.String, reasons: Schema.Array(Schema.Unknown) }),
)

/**
 * The commit moves HEAD to a tree whose root `.gitattributes` would be
 * refused. Judged at the session's base, the attribute check passes, so
 * the only reason is the moved HEAD (owner ruling of 2026-11-23).
 */
const launchRefusesMovedHead = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const base = yield* git(layout.supervisor, "rev-parse", "HEAD")
      yield* commitInWorktree(layout, "* text\n")
      const head = yield* git(layout.supervisor, "rev-parse", "HEAD")
      const run = yield* cli(layout, ["implement", "--waive"])
      expect([run.status, failureTag(run)]).toEqual([1, "CommandRefused"])
      const printed = yield* Schema.decodeUnknownEffect(PrintedRefusal)(
        Arr.join(run.err, "\n"),
      )
      expect(printed.reasons).toMatchObject([{ _tag: "HeadMoved", base, head }])
      expect(Arr.join(run.err, "\n")).not.toContain("WorktreeCheckFailed")
      expect(Arr.join(run.err, "\n")).not.toContain("AttributeSourcesRefused")
      expect(recorded(layout, "claude-launches")).toBeUndefined()
    }),
  )

describe("the candidate tree's attribute files", () => {
  it.effect(
    "an added root file with a conversion is refused before review launches",
    candidateRefused(".gitattributes", "* text\n"),
    endToEndMillis,
  )
  it.effect(
    "an edited root file is refused before review launches",
    editedRootRefused,
    endToEndMillis,
  )
  it.effect(
    "an added macro is refused before review launches",
    candidateRefused(".gitattributes", "[attr]x text\n"),
    endToEndMillis,
  )
  it.effect(
    "a nested file with Waxwing's line is refused even when the root may " +
      "hold it",
    candidateRefused("sub/.gitattributes", `${waxwingLine}\n`, [waxwingLine]),
    endToEndMillis,
  )
  it.effect(
    "a candidate filter is judged from the blob and never run",
    candidateFilterNotRun,
    endToEndMillis,
  )
  it.effect(
    "Waxwing's line added to the root passes when allowed",
    waxwingCandidatePasses,
    endToEndMillis,
  )
})

describe("the startup check's base", () => {
  it.effect(
    "session open judges the worktree's HEAD, not the base it was created at",
    openJudgesCurrentHead,
    endToEndMillis,
  )
  it.effect(
    "a launch refuses a HEAD that moved since the session opened, while " +
      "the attribute check still judges the session's base",
    launchRefusesMovedHead,
    endToEndMillis,
  )
})
