// The varied sessions of the `next` verdict tests and the readers of their
// verdicts and refusals.
// Split from next-verdicts.test.ts; its full header is in
// next-verdicts-holds.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readdirSync } from "node:fs"
import { OpId } from "../../src/domain/ids.ts"
import { JudgedCommand, NextRefused } from "../../src/domain/next.ts"
import { type SessionCommand } from "../../src/domain/session.ts"
import {
  BackUp,
  BackUpToAttempt,
  BackUpToOpen,
} from "../../src/domain/session-commands.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { type Harness } from "./session-harness-types.ts"
import { summaryOver, verdictsAreAllowed } from "./next-verdicts-fixtures.ts"

/** `harness.status` with `change` applied to its capabilities. */
export const varied = (
  harness: Harness,
  change: (
    capabilities: StatusContext["capabilities"],
  ) => Partial<StatusContext["capabilities"]>,
): StatusContext => ({
  ...harness.status,
  capabilities: {
    ...harness.status.capabilities,
    ...change(harness.status.capabilities),
  },
})

/**
 * Asserts the verdicts over `context` are `allowed`'s and differ from
 * `healthy`.
 */
export const changesAVerdict = (
  harness: Harness,
  context: StatusContext,
  healthy: ReadonlyArray<unknown>,
) =>
  Effect.map(verdictsAreAllowed(harness, context), (verdicts) => {
    expect(verdicts).not.toEqual(healthy)
  })

/** The handoff files the harness's state directory holds. */
export const handoffFiles = (harness: Harness) =>
  Arr.filter(readdirSync(harness.dir), (name) => name.endsWith(".handoff.md"))

/**
 * The verdict `next` shows over `context` for the first command `guard`
 * accepts, if it lists one.
 */
export const verdictOf = (
  harness: Harness,
  context: StatusContext,
  guard: (command: SessionCommand) => boolean,
) =>
  Effect.map(summaryOver(harness, context), (summary) =>
    Option.map(
      Arr.findFirst(
        Arr.filter(summary.lines, Schema.is(JudgedCommand)),
        (line) => guard(line.command),
      ),
      (line) => line.verdict,
    ),
  )

/** The refusal tags of a verdict; none when it allows. */
export const refusalsOf = (verdict: unknown): ReadonlyArray<string> =>
  Schema.is(NextRefused)(verdict) ? verdict.refusals : []

/**
 * Whether `command` is a back-up to `target`'s tag and, for an attempt, its op.
 */
export const backUpTo =
  (opId: Option.Option<OpId>) =>
  (command: SessionCommand): boolean =>
    Schema.is(BackUp)(command) &&
    Option.match(opId, {
      onNone: () => Schema.is(BackUpToOpen)(command.target),
      onSome: (op) =>
        Schema.is(BackUpToAttempt)(command.target) &&
        command.target.opId === op,
    })
