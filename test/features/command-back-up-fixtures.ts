// Shared steps of the back-up rule tests: a back-up command to a target and the
// session it runs in.
import { type BackUpTarget, BackUp } from "../../src/domain/session-commands.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Option } from "effect"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { expect } from "@effect/vitest"

/** `back-up` to `target`, refunding unless `keepCount`. */
export const backUpTo = (target: BackUpTarget, keepCount = false) =>
  new BackUp({ target, keepCount })

/** The open session's facts in `log`; the test fails when none is open. */
export const sessionIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(openSessionOf(foldSession(log).state), () =>
    expect.unreachable("no session open"),
  )

/** The open session's line in `log`; the test fails when none is open. */
export const lineIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(lineOf(log), () => expect.unreachable("no session open"))
