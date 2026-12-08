// The entries a check runs, in order (dogfood-26 ruling 2): setup at index 0
// when configured, named `setup` and stopping the rest when it fails, then
// each command in the configuration's order with its own `stopOnFailure`.
import { Array as Arr, Option } from "effect"
import {
  type CheckSetup,
  type ConfiguredCheck,
  setupEntryName,
} from "../domain/check-endings.ts"
import type { CheckIntended } from "../domain/check-events.ts"

/** One entry of a check: setup, or a configured command, in its place. */
export interface PlannedEntry {
  readonly index: number
  readonly name: string
  readonly argv: readonly [string, ...Array<string>]
  readonly timeoutSeconds: number
  readonly stopOnFailure: boolean
}

/** Every entry of `intended`, setup first when it has one. */
export const plannedEntries = (
  intended: CheckIntended,
): ReadonlyArray<PlannedEntry> => {
  const setups = Arr.map(Option.toArray(intended.setup), setupEntry)
  return Arr.appendAll(
    setups,
    Arr.map(intended.commands, commandEntryAfter(Arr.length(setups))),
  )
}

/** The setup entry: index 0, named `setup`, stopping the rest on failure. */
const setupEntry = (setup: CheckSetup): PlannedEntry => ({
  index: 0,
  name: setupEntryName,
  argv: setup.argv,
  timeoutSeconds: setup.timeoutSeconds,
  stopOnFailure: true,
})

/** A command's entry, after `offset` setup entries. */
const commandEntryAfter =
  (offset: number) =>
  (command: ConfiguredCheck, position: number): PlannedEntry => ({
    index: offset + position,
    name: command.name,
    argv: command.argv,
    timeoutSeconds: command.timeoutSeconds,
    stopOnFailure: command.stopOnFailure,
  })
