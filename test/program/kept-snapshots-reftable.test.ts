// In a reftable repository status shows the listing incomplete with its
// reason, and `close --finished` succeeds, deleting what it lists and
// leaving a dangling symbolic ref (review 3 F3), an alias of the open ref
// that sorts after it included.
// Split from kept-snapshots.test.ts; its full header is in
// kept-snapshots-attempts.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Schema, String } from "effect"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { SessionClosed } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import {
  type ListKeptRefs,
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { status } from "../../src/program/status.ts"
import { KeptRefsIncomplete } from "../../src/program/status-entries.ts"
import { startGit } from "../../src/runtime/git.ts"
import { cleanRun, emptyHome, git, withRepo } from "../runtime/git-repo.ts"
import { afterClean, sessionIdOf } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reftableSetting } from "./snapshot-setting.ts"
import { nowhere } from "./kept-snapshots-fixtures.ts"

/**
 * `close --finished` with the session's refs in a reftable repository
 * (review 3 F3 re-review): the session runs over the harness's repository,
 * then the close and status use the real keeper and listing over a
 * reftable repository holding the session's kept open ref and a dangling
 * symbolic ref under its prefix. The close succeeds and is recorded, the
 * listed ref is deleted, the dangling ref remains, nothing it names is
 * created, and status still reports the listing incomplete with its reason.
 */
const reftableFinishedClose = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      yield* afterClean(harness)
      const sessionId = yield* sessionIdOf(harness)
      const setting = yield* reftableSetting(dir)
      const keeperOver = () =>
        snapshotKeeperWith(startGit, noAttributeAllowance)(
          emptyHome,
          setting.state,
        )(setting.identity)
      const tree = Revision.make(
        yield* git(
          setting.identity.path,
          "rev-parse",
          `${setting.base}^{tree}`,
        ),
      )
      const open = yield* keeperOver().keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      const dangling = `refs/tarlatan/${sessionId}/op-dangling/end`
      yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
      const isSymbolic = Effect.map(
        cleanRun(setting.identity.path, ["symbolic-ref", "--quiet", dangling]),
        (run) => run.exitCode === 0,
      )
      expect(yield* isSymbolic).toBe(true)
      const refsThere = (prefix: string) =>
        Effect.map(
          git(
            setting.identity.path,
            "for-each-ref",
            "--format=%(refname)",
            prefix,
          ),
          (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
        )
      expect(yield* refsThere("refs/tarlatan/")).toEqual([open.ref])
      const context: SessionContext = {
        ...harness.context,
        capabilities: { ...harness.context.capabilities, keeper: keeperOver },
      }
      yield* closeFinished(context, { note: "done", attest: true })
      expect(
        Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
      ).toMatchObject([{ how: CloseKinds.Finished }])
      expect(yield* refsThere("refs/tarlatan/")).toEqual([])
      expect(yield* isSymbolic).toBe(true)
      expect(yield* refsThere(nowhere)).toEqual([])
      const listKeptRefs: ListKeptRefs = () =>
        listKeptRefsWith(startGit)(emptyHome)(setting.identity)
      const report = yield* status({
        ...harness.status,
        capabilities: { ...harness.status.capabilities, listKeptRefs },
      })
      expect(report.keptRefs).toMatchObject({
        _tag: "KeptRefsIncomplete",
        sessions: [],
      })
      const reason = Schema.is(KeptRefsIncomplete)(report.keptRefs)
        ? report.keptRefs.reason
        : ""
      expect(reason).toContain("reftable storage")
      expect(reason).toContain("dangling symbolic ref")
    }),
  )

/**
 * `close --finished` in a reftable repository whose session holds its kept
 * open ref and `z-alias`, a symbolic ref to it that sorts after it (review
 * 3 F3 re-review): the open ref is deleted first, which leaves the alias
 * dangling, and the alias is still deleted, so the close succeeds with
 * nothing left and no `KeptRefsRemain`.
 */
const reftableAliasClose = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      yield* afterClean(harness)
      const sessionId = yield* sessionIdOf(harness)
      const setting = yield* reftableSetting(dir)
      const keeperOver = () =>
        snapshotKeeperWith(startGit, noAttributeAllowance)(
          emptyHome,
          setting.state,
        )(setting.identity)
      const tree = Revision.make(
        yield* git(
          setting.identity.path,
          "rev-parse",
          `${setting.base}^{tree}`,
        ),
      )
      const open = yield* keeperOver().keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      const alias = `refs/tarlatan/${sessionId}/z-alias`
      yield* git(setting.identity.path, "symbolic-ref", alias, open.ref)
      const refsThere = (prefix: string) =>
        Effect.map(
          git(
            setting.identity.path,
            "for-each-ref",
            "--format=%(refname)",
            prefix,
          ),
          (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
        )
      expect(yield* refsThere("refs/tarlatan/")).toEqual([open.ref, alias])
      const context: SessionContext = {
        ...harness.context,
        capabilities: { ...harness.context.capabilities, keeper: keeperOver },
      }
      const exit = yield* Effect.exit(
        closeFinished(context, { note: "done", attest: true }),
      )
      expect(Exit.isSuccess(exit)).toBe(true)
      expect(
        Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
      ).toMatchObject([{ how: CloseKinds.Finished }])
      expect(yield* refsThere("refs/tarlatan/")).toEqual([])
      expect(
        (yield* cleanRun(setting.identity.path, [
          "symbolic-ref",
          "--quiet",
          alias,
        ])).exitCode,
      ).not.toBe(0)
    }),
  )

describe("kept refs at the close and in status", () => {
  it.effect(
    "in a reftable repository, close --finished is recorded and succeeds, " +
      "deleting the listed ref and leaving the dangling one, and status " +
      "reports the listing incomplete (review 3 F3 re-review)",
    () => withHarness({ repository: true }, reftableFinishedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "in a reftable repository, close --finished deletes an alias of the " +
      "open ref that sorts after it, dangling by its turn (review 3 F3 " +
      "re-review)",
    () => withHarness({ repository: true }, reftableAliasClose),
    repositoryHarnessMillis,
  )
})
