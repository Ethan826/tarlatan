// `status` shows the session's current tree and its logged changes
// (dogfood-22 owner ruling 11), as printed by the CLI's `main` over the
// production composition: `report.state.session.currentTree` is the last
// change's `to`, encoded as any optional tree is; `report.changes` holds
// the open session's two changes in log order, another session's change
// appended between them left out, each with `patchIntact`, false once its
// patch is altered; a recorded change ref lists as `KeptAtChange` and an
// unrecorded one as an orphan; after the session closes `changes` is empty.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Formatter, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { git } from "../runtime/git-repo.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import {
  type Layout,
  ledgerBusyMillis,
  withLayout,
} from "../program/production-harness-layout.ts"
import { openedSession, succeeded } from "../program/production-harness-run.ts"
import {
  changeRef,
  changeRun,
  loggedOf,
  openedSessionId,
} from "./change-facade-fixtures.ts"

/** The part of the printed status this test reads. */
const Shown = Schema.fromJsonString(
  Schema.Struct({
    report: Schema.Struct({
      state: Schema.Unknown,
      changes: Schema.Unknown,
      keptRefs: Schema.Unknown,
    }),
  }),
)

/** `status` through the CLI, its report's fields decoded. */
const shownStatus = (layout: Layout) =>
  Effect.flatMap(succeeded(layout, ["status"]), (run) =>
    Schema.decodeUnknownEffect(Shown)(Arr.join(run.out, "\n")),
  )

/** An optional tree as `status` prints it, read back as plain JSON. */
const printedOption = (tree: Revision) =>
  Effect.map(
    Schema.encodeEffect(Schema.Option(Revision))(Option.some(tree)),
    (encoded): unknown => JSON.parse(Formatter.formatJson(encoded)),
  )

/** A change of another session, appended at the log's end by hand. */
const foreignChange = (layout: Layout) =>
  Effect.scoped(
    Effect.gen(function* () {
      const log = yield* openProjectLog(
        `${layout.state}/log.sqlite`,
        ledgerBusyMillis,
      )
      const logged = yield* log.readFrom(LogPosition.make(0))
      const position = Option.getOrElse(
        Option.map(Arr.last(logged), (entry) => entry.position),
        () => LogPosition.make(0),
      )
      yield* log.append(position, [
        new ChangeRecorded({
          sessionId: SessionId.make("s-other"),
          opId: OpId.make("op-other"),
          by: ChangeAuthors.Coordinator,
          note: "Another session's change.",
          from: Revision.make("1".repeat(40)),
          to: Revision.make("2".repeat(40)),
          paths: [{ path: "x.txt", status: PathChangeStatuses.Added }],
          patchFile: `${layout.state}/s-other.op-other.change.patch`,
          patchDigest: Sha256.make("3".repeat(64)),
        }),
      ])
    }),
  )

/** One change: a file written by hand, then `tl change`. */
const changed = (layout: Layout, name: string, note: string) =>
  Effect.gen(function* () {
    writeFileSync(`${layout.supervisor}/${name}`, `${note}\n`)
    const run = yield* changeRun(layout, note)
    expect(run.status).toBe(0)
    return yield* loggedOf(run.out)
  })

/** A change as `status` prints it, written out from what the test knows. */
const printedChange = (
  layout: Layout,
  sessionId: string,
  logged: Effect.Success<ReturnType<typeof loggedOf>>,
  note: string,
) => {
  const patchFile = `${layout.state}/${sessionId}.${logged.opId}.change.patch`
  return {
    change: {
      _tag: "ChangeRecorded",
      sessionId,
      opId: logged.opId,
      by: "owner",
      note,
      from: logged.from,
      to: logged.to,
      paths: logged.paths.map((entry) => ({ ...entry })),
      patchFile,
      patchDigest: createHash("sha256")
        .update(readFileSync(patchFile))
        .digest("hex"),
    },
    patchIntact: true,
  }
}

const changesShown = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const sessionId = yield* openedSessionId(layout)
      const first = yield* changed(layout, "a.txt", "First by hand.")
      yield* foreignChange(layout)
      const second = yield* changed(layout, "b.txt", "Second by hand.")
      expect(second.from).toBe(first.to)
      const shown = yield* shownStatus(layout)
      expect(shown.report.state).toMatchObject({
        session: { currentTree: yield* printedOption(second.to) },
      })
      const firstShown = printedChange(
        layout,
        sessionId,
        first,
        "First by hand.",
      )
      const secondShown = printedChange(
        layout,
        sessionId,
        second,
        "Second by hand.",
      )
      expect(shown.report.changes).toEqual([firstShown, secondShown])
      writeFileSync(firstShown.change.patchFile, "altered\n")
      const altered = yield* shownStatus(layout)
      expect(altered.report.changes).toEqual([
        { ...firstShown, patchIntact: false },
        secondShown,
      ])
      yield* refsShown(layout, sessionId, first.opId)
      yield* succeeded(layout, ["session", "close", "--abandoned"])
      expect((yield* shownStatus(layout)).report.changes).toEqual([])
    }),
  )

/**
 * The recorded change ref lists as `KeptAtChange`, not an orphan; one
 * written by hand that no `SnapshotKept` names lists as an orphan.
 */
const refsShown = (layout: Layout, sessionId: string, recorded: string) =>
  Effect.gen(function* () {
    const kept = changeRef(sessionId, recorded)
    const stray = changeRef(sessionId, "op-stray")
    yield* git(layout.owner, "update-ref", stray, kept)
    const tree = yield* git(layout.owner, "rev-parse", `${kept}^{tree}`)
    const shown = yield* shownStatus(layout)
    expect(shown.report.keptRefs).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId }],
    })
    const listed = JSON.stringify(shown.report.keptRefs)
    const entryOf = (ref: string, opId: string, orphan: boolean) =>
      JSON.stringify({
        ref,
        tree,
        point: { _tag: "KeptAtChange", opId },
        orphan,
      })
    expect(listed).toContain(entryOf(kept, recorded, false))
    expect(listed).toContain(entryOf(stray, "op-stray", true))
  })

describe("status shows the current tree and the logged changes", () => {
  it.effect(
    "in log order, the session's own, with their patches' integrity",
    changesShown,
    endToEndMillis,
  )
})
