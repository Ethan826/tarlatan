// Shared steps of the `tl change` Program tests (dogfood-22 owner ruling
// 10): the command's context over the session harness, with the patch read
// by real git over a real repository or by a fake that records its calls
// and answers as a script says.
import { Effect, Option } from "effect"
import { constant } from "effect/Function"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import {
  type ChangeGit,
  ChangePatchUnread,
  changeGitWith,
} from "../../src/program/change-git.ts"
import {
  type ChangeContext,
  type ChangeOptions,
  logChange,
} from "../../src/program/change.ts"
import { startGitBytes } from "../../src/runtime/git.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { type Harness } from "./session-harness-types.ts"

/** How `tl change` reads its patch for a worktree. */
type ChangeGitOf = ChangeContext["capabilities"]["changeGit"]

/** One patch the fake read: the two trees. */
export interface PatchCall {
  readonly from: Revision
  readonly to: Revision
}

/**
 * What the fake patch read answers: the bytes, or a failure when `fails`
 * is set; a test changes it before a command.
 */
export interface PatchScript {
  bytes: Uint8Array
  fails: boolean
}

/** The fake patch read's default bytes: `a` and a newline. */
export const fakePatchBytes = Uint8Array.of(97, 10)

/** A fresh script: the default bytes, no failure. */
export const freshPatchScript = (): PatchScript => ({
  bytes: fakePatchBytes,
  fails: false,
})

/** A fake `ChangeGit` for every worktree, recording each read in `calls`. */
export const fakeChangeGit = (calls: Array<PatchCall>, script: PatchScript) =>
  constant(fakePatchRead(calls, script))

/** The fake patch read: records the trees, answers as `script` says. */
const fakePatchRead = (
  calls: Array<PatchCall>,
  script: PatchScript,
): ChangeGit => ({
  patch: (from, to) =>
    Effect.suspend(() => {
      calls.push({ from, to })
      return script.fails
        ? Effect.fail(new ChangePatchUnread({ reason: "injected" }))
        : Effect.succeed(script.bytes)
    }),
})

/** The production `ChangeGit` over the tests' empty git home. */
export const realChangeGit = changeGitWith(startGitBytes)(emptyHome)

/** `tl change`'s context over `harness`, with `changeGit` for the patch. */
export const changeContextOf = (
  harness: Harness,
  changeGit: ChangeGitOf = realChangeGit,
): ChangeContext => ({
  capabilities: {
    log: harness.context.capabilities.log,
    lock: harness.context.capabilities.lock,
    stateFiles: harness.context.capabilities.stateFiles,
    newId: harness.context.capabilities.newId,
    checkWorktree: harness.context.capabilities.checkWorktree,
    handoffGit: harness.context.capabilities.handoffGit,
    keeper: harness.context.capabilities.keeper,
    readRegularFile: harness.context.capabilities.readRegularFile,
    changeGit,
  },
  settings: { stateDir: harness.context.settings.stateDir },
})

/** The note every change in these tests carries. */
export const changeNote = "Fixed the greeting by hand."

/**
 * Runs `tl change --by owner --note <changeNote>` over `harness`, with
 * `changeGit` reading the patch (real git by default).
 */
export const changed = (harness: Harness, changeGit = realByDefault) =>
  logChange(changeContextOf(harness, gitOf(changeGit)), byTheOwner)

/** No patch read given: real git reads it. */
const realByDefault: Option.Option<ChangeGitOf> = Option.none()

/** The owner's options for every change here. */
const byTheOwner: ChangeOptions = { by: ChangeAuthors.Owner, note: changeNote }

/** The patch read given, else real git. */
const gitOf = (changeGit: Option.Option<ChangeGitOf>) =>
  Option.getOrElse(changeGit, () => realChangeGit)
