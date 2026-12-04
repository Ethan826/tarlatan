// In a reftable repository status shows the listing incomplete with its
// reason and the refs it could list (review 3 F3).
// Split from kept-snapshots.test.ts; its full header is in
// kept-snapshots-attempts.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  type ListKeptRefs,
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { status } from "../../src/program/status.ts"
import { KeptRefsIncomplete } from "../../src/program/status-entries.ts"
import { startGit } from "../../src/runtime/git.ts"
import { emptyHome, git, withRepo } from "../runtime/git-repo.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reftableSetting } from "./snapshot-setting.ts"
import { nowhere } from "./kept-snapshots-fixtures.ts"

/**
 * Status over the harness's log, with the ref listing run in a reftable
 * repository (review 3 F3) that holds a kept ref and a dangling symbolic
 * ref: it shows the kept ref and the listing incomplete with its reason.
 */
const reftableStatusIncomplete = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      const setting = yield* reftableSetting(dir)
      const sessionId = SessionId.make("s-rt")
      const keeper = snapshotKeeperWith(startGit, noAttributeAllowance)(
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
      const open = yield* keeper.keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      yield* git(
        setting.identity.path,
        "symbolic-ref",
        `refs/tarlatan/${sessionId}/op-1/end`,
        nowhere,
      )
      const listKeptRefs: ListKeptRefs = () =>
        listKeptRefsWith(startGit)(emptyHome)(setting.identity)
      const report = yield* status({
        ...harness.status,
        capabilities: { ...harness.status.capabilities, listKeptRefs },
      })
      expect(report.keptRefs).toMatchObject({
        _tag: "KeptRefsIncomplete",
        sessions: [
          {
            sessionId,
            refs: [{ ref: open.ref, tree: Option.some(tree), orphan: true }],
          },
        ],
      })
      const reason = Schema.is(KeptRefsIncomplete)(report.keptRefs)
        ? report.keptRefs.reason
        : ""
      expect(reason).toContain("reftable storage")
      expect(reason).toContain("dangling symbolic ref")
    }),
  )

describe("kept refs at the close and in status", () => {
  it.effect(
    "in a reftable repository, status shows the refs it could list and the " +
      "listing incomplete with its reason (review 3 F3)",
    () => withHarness({}, reftableStatusIncomplete),
    repositoryHarnessMillis,
  )
})
