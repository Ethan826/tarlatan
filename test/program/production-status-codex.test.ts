// `status` and the reviewer's Codex home (dogfood-9 owner rulings 4, 5
// and 9): it judges the home read-only and never creates it, and reports
// the reviewer's login present or missing, with the command that makes
// it, from `lstat` alone. A refused or missing home is shown, never a
// failure. Production's other commands do not make the home either; only
// a review does.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync, rmSync, writeFileSync } from "node:fs"
import {
  codexHomePaths,
  codexLoginCommand,
} from "../../src/program/codex-home.ts"
import { expectedLoginLine } from "./codex-home-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  openedSession,
  openedSessionWithoutHome,
  succeeded,
} from "./production-harness-run.ts"
import { treeOf } from "./state-tree.ts"

/** The part of the printed report these tests read. */
const Shown = Schema.Struct({
  codexHome: Schema.Struct({
    _tag: Schema.String,
    path: Schema.String,
    reasons: Schema.optional(Schema.Array(Schema.String)),
  }),
  codexLogin: Schema.Struct({
    _tag: Schema.String,
    path: Schema.String,
    command: Schema.optional(Schema.String),
  }),
})

/** Runs `status` and decodes what it printed. */
const shownStatus = (layout: Layout) =>
  Effect.flatMap(succeeded(layout, ["status"]), (run) =>
    Schema.decodeUnknownEffect(Schema.fromJsonString(Shown))(
      Arr.join(run.out, "\n"),
    ),
  )

const homeAndLoginShown = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSession(layout)
      const before = treeOf(layout.state)
      const shown = yield* shownStatus(layout)
      expect(shown.codexHome).toEqual({
        _tag: "CodexHomeUsable",
        path: paths.root,
      })
      expect(shown.codexLogin).toEqual({
        _tag: "CodexLoginPresent",
        path: paths.login,
      })
      expect(treeOf(layout.state)).toEqual(before)
    }),
  )

const missingHomeNotMade = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSessionWithoutHome(layout)
      expect(existsSync(paths.root)).toBe(false)
      const shown = yield* shownStatus(layout)
      expect(existsSync(paths.root)).toBe(false)
      expect(shown.codexHome).toEqual({
        _tag: "CodexHomeRefused",
        path: paths.root,
        reasons: [
          "codex-home is missing",
          "home/ is missing",
          "codex/ is missing",
        ],
      })
      expect(shown.codexLogin).toEqual({
        _tag: "CodexLoginMissing",
        path: paths.login,
        command: codexLoginCommand(paths),
      })
      expect(shown.codexLogin.command).toBe(expectedLoginLine(paths))
    }),
  )

const contaminatedShown = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSession(layout)
      writeFileSync(`${paths.codexHome}/config.toml`, 'model = "other"\n')
      rmSync(paths.login, { recursive: false, force: false })
      const before = treeOf(layout.state)
      const shown = yield* shownStatus(layout)
      expect(shown.codexHome).toEqual({
        _tag: "CodexHomeRefused",
        path: paths.root,
        reasons: ["holds codex/config.toml, which the reviewer would load"],
      })
      expect(shown.codexLogin).toMatchObject({
        _tag: "CodexLoginMissing",
        path: paths.login,
      })
      expect(treeOf(layout.state)).toEqual(before)
    }),
  )

describe("status and the reviewer's Codex home", () => {
  it.effect(
    "shows a usable home and the login present",
    homeAndLoginShown,
    endToEndMillis,
  )
  it.effect(
    "shows a missing home refused and the login missing with its " +
      "command, and makes neither",
    missingHomeNotMade,
    endToEndMillis,
  )
  it.effect(
    "shows a contaminated home with its reason and changes nothing",
    contaminatedShown,
    endToEndMillis,
  )
})
