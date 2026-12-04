import { type BackUpTarget, BackUp } from "../../src/domain/session.ts"
import { type ProjectEvent } from "../../src/domain/events.ts"
import { Option } from "effect"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { expect } from "@effect/vitest"

/** `back-up` to `target`, refunding unless `keepCount`. */
export const backUpTo = (target: BackUpTarget, keepCount = false) =>
  new BackUp({ target, keepCount })

/** The open session's facts in `log`; the test fails when none is open. */
export const sessionIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(openSessionOf(foldSession(log).state), () =>
    expect.unreachable("no session open"),
  )
