// Must fail: a function that passes itself as the callback of an array
// method (rigor/no-unbounded-recursion, dogfood-49b2).
interface Tree {
  readonly value: number
  readonly children: ReadonlyArray<Tree>
}

export const values = (tree: Tree): ReadonlyArray<number> => [
  tree.value,
  ...tree.children.flatMap(values),
]
