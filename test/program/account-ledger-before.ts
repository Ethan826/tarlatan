// The account `tl account` built before its section "Findings" (dogfood-53,
// ruling 6), for the tests that compare the new account with it: the same
// pipeline as Program's account (src/program/account.ts) without its last
// step, from the same made-up repository and state directory: the walk and
// its reads, the justification and, with `--to`, the landing.
import { Effect, Option } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  correctionNeeds,
  reachedRows,
} from "../../src/features/account-corrections.ts"
import { justifiedAccount } from "../../src/features/account-justified.ts"
import { selectSession } from "../../src/features/account-session.ts"
import { walkSession } from "../../src/features/account-walk.ts"
import { correctionReads } from "../../src/program/account-correction-reads.ts"
import type { AccountGit } from "../../src/program/account-git.ts"
import { landedOn, landingTarget } from "../../src/program/account-landing.ts"
import {
  gitOrUnprepared,
  preparedFor,
  readerOf,
  walkedAccount,
} from "../../src/program/account-reads.ts"
import { logOf } from "../features/account-fixtures.ts"
import { fakeGit } from "./account-fake-git.ts"
import type { Trees } from "./account-justify-run.ts"
import {
  type FakeDirectory,
  fakeStateFiles,
  stateDir,
} from "./account-state-files.ts"

/** What a run may change: git, and the landing `to`. */
export interface BeforeOptions {
  readonly git?: AccountGit
  readonly to?: string
}

/**
 * The account of `events` over `trees` and the state directory `entries`
 * as `tl account` built it before the section (see the module comment).
 */
export const accountBefore = (
  events: ReadonlyArray<ProjectEvent>,
  trees: Trees,
  entries: FakeDirectory,
  options: BeforeOptions = {},
) =>
  Effect.gen(function* () {
    const state = fakeStateFiles(entries)
    const git = options.git ?? fakeGit(trees).git
    const selected = selectSession(logOf(events), Option.none(), "/log")
    const span = yield* Effect.fromResult(selected)
    const walk = walkSession(span)
    const to = Option.fromNullishOr(options.to)
    const prepared = yield* preparedFor(
      Effect.succeed(() => git),
      span,
      walk,
      to,
    )
    const walked = yield* walkedAccount(span, walk, readerOf(prepared))
    const reached = reachedRows(walk.rows, walked.account.stop)
    const read = yield* correctionReads(
      state.files,
      stateDir,
      correctionNeeds(span, reached),
    )
    const justified = justifiedAccount(walked.account, {
      span,
      corrections: read.reads,
      problems: read.problems,
    })
    return yield* Option.match(to, {
      onNone: () => Effect.succeed(justified),
      onSome: (revision) =>
        Effect.flatMap(
          landingTarget(gitOrUnprepared(prepared), revision),
          (target) =>
            landedOn(justified, target, walked.baseToFinal, readerOf(prepared)),
        ),
    })
  })
