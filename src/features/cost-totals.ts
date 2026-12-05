// Totals over attempts (dogfood-20 owner ruling 6): a sum with how many
// attempts gave a value, so a field some attempts lack shows as partial,
// never as a smaller whole. A sum out of range is `TotalOverflowed`, never
// wrapped, rounded or infinite: a token sum that would pass
// `Number.MAX_SAFE_INTEGER`, or a dollar sum that is not finite (the
// coordinator's ruling R2 on review finding F5). Apart from
// step-cost-totals.ts, which decides what is summed.
import { Array as Arr, Number, Option, Schema } from "effect"
import {
  type CheckedTotal,
  type Total,
  TotalOverflowed,
} from "../domain/step-cost-totals.ts"
import { safeTokenSum } from "./step-cost.ts"

/**
 * Records whose `K` fields each hold a count that may be absent.
 */
export type Counts<K extends string> = Readonly<
  Record<K, Option.Option<number>>
>

const isFiniteSum = Schema.is(Schema.Finite)

/**
 * A token total over `values`, one per attempt that gave one: the sum, or
 * {@link domain/step-cost-totals!TotalOverflowed} when it would pass
 * `Number.MAX_SAFE_INTEGER`.
 */
export const tokenTotal = (values: ReadonlyArray<number>): CheckedTotal =>
  checkedTotal(safeTokenSum(values), Arr.length(values))

/**
 * A dollar total over `values`, one per attempt that gave one: the sum, or
 * {@link domain/step-cost-totals!TotalOverflowed} when it is not finite.
 */
export const dollarTotal = (values: ReadonlyArray<number>): CheckedTotal =>
  checkedTotal(
    Option.filter(Option.some(Number.sumAll(values)), isFiniteSum),
    Arr.length(values),
  )

/**
 * The total of field `name` over `records`, by `total`, absent when none of
 * them gave it.
 */
export const totalOver =
  <K extends string>(
    records: ReadonlyArray<Counts<K>>,
    total: (values: ReadonlyArray<number>) => CheckedTotal,
  ) =>
  (name: K): Option.Option<CheckedTotal> =>
    presentTotal(valuesOf(records, name), total)

/**
 * The token total of field `name` over `records`, absent when none of them
 * gave it.
 */
export const tokenTotalOver = <K extends string>(
  records: ReadonlyArray<Counts<K>>,
) => totalOver(records, tokenTotal)

/** The values of field `name` that `records` hold, in order. */
export const valuesOf = <K extends string>(
  records: ReadonlyArray<Counts<K>>,
  name: K,
): ReadonlyArray<number> => Arr.getSomes(Arr.map(records, fieldOf(name)))

/** `total` of `values`, absent when there are none. */
export const presentTotal = <T>(
  values: ReadonlyArray<number>,
  total: (values: ReadonlyArray<number>) => T,
): Option.Option<T> =>
  Arr.isReadonlyArrayNonEmpty(values)
    ? Option.some(total(values))
    : Option.none()

/** A sum in range as a total of `from` values, or that it overflowed. */
const checkedTotal = (sum: Option.Option<number>, from: number): CheckedTotal =>
  Option.match(sum, {
    onNone: () => new TotalOverflowed({ from }),
    onSome: (inRange): Total => ({ sum: inRange, from }),
  })

/** One record's value of a count field. */
const fieldOf =
  <K extends string>(name: K) =>
  (record: Counts<K>): Option.Option<number> =>
    record[name]
