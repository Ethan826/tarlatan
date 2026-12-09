// Test helper (dogfood-33 ruling 2, owner F4; review mxgfsym9-ay60gw, F4):
// the admission and waiver state a session review's failed creation of
// its temporary directory leaves, as the editor's does today.
import { expect } from "@effect/vitest"
import { Array as Arr, Schema } from "effect"
import { Waived } from "../../src/domain/events.ts"
import type { Harness } from "./session-harness-types.ts"
import { ledgerRows } from "./session-tracing.ts"

/**
 * Asserts, over the trace of the failed review alone, that the
 * admission's `Grant` is its one ledger write and its last write, with no
 * `GrantCanceled` or `Charged` and nothing published or started after it,
 * and that the log holds the `Waived` events from before (`waivedBefore`
 * of them) and those the review logged: the waiver used on the grant
 * stays recorded.
 */
export const admittedAsToday = (
  harness: Harness,
  waivedBefore: number,
  waivedAfter: ReadonlyArray<Waived>,
) => {
  const ledger = Arr.filter(harness.trace, (entry) => entry.kind === "ledger")
  expect(ledger).toMatchObject([ledgerRows("Grant")])
  const grantAt = harness.trace.findIndex((entry) => entry.kind === "ledger")
  expect(grantAt).toBeGreaterThanOrEqual(0)
  expect(harness.trace.slice(grantAt + 1)).toEqual([])
  const waivedLogged = Arr.filter(harness.trace, (entry) =>
    Arr.some(entry.items, Schema.is(Waived)),
  ).length
  expect(waivedAfter.length).toBe(waivedBefore + waivedLogged)
}
