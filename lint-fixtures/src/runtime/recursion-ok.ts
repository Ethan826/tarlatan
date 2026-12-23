// Clean control for the recursion fixtures (dogfood-49b2): the shapes of
// recursion-*.ts written with combinators, which
// rigor/no-unbounded-recursion leaves alone.
import { Array as Arr, Effect, Option } from "effect"

interface Tree {
  readonly value: number
  readonly children: ReadonlyArray<Tree>
}

const two = 2

export const depth = (n: number): number => Math.max(n, 0)

export const isOdd = (n: number): boolean => Math.abs(n % two) === 1

const add = (total: number, k: number): number => total + k

export const sumTo = (n: number): number =>
  Arr.reduce(Arr.range(0, Math.max(n, 0)), 0, add)

const step = (
  stack: ReadonlyArray<Tree>,
): Option.Option<readonly [number, ReadonlyArray<Tree>]> =>
  Option.map(
    Arr.head(stack),
    (tree): readonly [number, ReadonlyArray<Tree>] => [
      tree.value,
      [...tree.children, ...Arr.drop(stack, 1)],
    ],
  )

export const values = (tree: Tree): ReadonlyArray<number> =>
  Arr.unfold([tree], step)

const decrement = (m: number): Effect.Effect<number> =>
  Effect.succeed(Math.max(m - 1, 0))

export const countDown = (n: number): Effect.Effect<number> =>
  Effect.reduce(Arr.range(1, Math.max(n, 1)), () => n, decrement)
