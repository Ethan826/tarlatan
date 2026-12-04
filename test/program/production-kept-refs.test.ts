// Snapshots kept by ref through the production composition (dogfood-8
// owner rulings 6 and 8): `session open` run by the CLI keeps the open
// tree on `refs/tarlatan/<sessionId>/open` in the target repository, so
// production wires the real keeper, not a fake; status lists that ref
// with its tree; and with git's HOME refused, status reports the listing
// skipped with the reason and still exits 0.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { rmSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"

/** The part of the printed status these tests read. */
const Shown = Schema.fromJsonString(
  Schema.Struct({ report: Schema.Struct({ keptRefs: Schema.Unknown }) }),
)

/** The kept refs `status` printed, as printed. */
const shownKeptRefs = (out: ReadonlyArray<string>) =>
  Effect.map(
    Schema.decodeUnknownEffect(Shown)(Arr.join(out, "\n")),
    (shown) => shown.report.keptRefs,
  )

/** The ref names under `refs/tarlatan/` in the owner's repository. */
const keptRefNames = (layout: Layout) =>
  git(
    layout.owner,
    "for-each-ref",
    "--format=%(refname) %(tree)",
    "refs/tarlatan/",
  )

const openKeepsRef = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const listed = yield* keptRefNames(layout)
      expect(listed).toMatch(/^refs\/tarlatan\/[0-9a-z-]+\/open [0-9a-f]{40}$/)
      const [ref, tree] = listed.split(" ")
      const sessionId = ref?.split("/")[2]
      const run = yield* succeeded(layout, ["status"])
      expect(yield* shownKeptRefs(run.out)).toEqual({
        _tag: "KeptRefsListed",
        sessions: [
          {
            sessionId,
            refs: [{ ref, tree, point: { _tag: "KeptAtOpen" }, orphan: false }],
          },
        ],
      })
    }),
  )

const listingSkippedWithoutHome = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      rmSync(`${layout.state}/git-home`, { recursive: true, force: false })
      const run = yield* cli(layout, ["status"])
      expect(run.status).toBe(0)
      const shown = yield* shownKeptRefs(run.out)
      expect(shown).toMatchObject({ _tag: "KeptRefsSkipped" })
      expect(JSON.stringify(shown)).toContain("git's HOME")
    }),
  )

describe("snapshots kept by ref in production", () => {
  it.effect(
    "session open keeps the open tree on its ref, which status lists",
    openKeepsRef,
    endToEndMillis,
  )
  it.effect(
    "status reports the ref listing skipped when git's HOME is refused, " +
      "and exits 0",
    listingSkippedWithoutHome,
    endToEndMillis,
  )
})
