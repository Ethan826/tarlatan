// Shared steps of the session-fold tests: the state and the session a log folds
// to, with an implemented and a reviewed attempt.
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { foldSession } from "../../src/features/session.ts"
import { Option } from "effect"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { expect } from "@effect/vitest"
import {
  opened,
  intended,
  launched,
  finished,
  approved,
} from "./session-fixtures.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"

export const stateOf = (log: ReadonlyArray<ProjectEvent>) =>
  foldSession(log).state

/** The open session's facts; the test fails when no session is open. */
export const sessionOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(openSessionOf(stateOf(log)), () =>
    expect.unreachable("no open session"),
  )

export const implemented = [
  opened(),
  intended(1),
  launched(1),
  finished(1, new Success()),
]

export const reviewed = [
  ...implemented,
  approved(1, Roles.Reviewer),
  intended(2, Roles.Reviewer),
]
