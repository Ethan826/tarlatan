// Shared step of the `createWorktree` tests: a creation request.
// Split from worktree-create-runner.test.ts; its full header is in
// worktree-create-refusals.test.ts.
import { Option } from "effect"

export const request = (owner: string, path: string) => ({
  ownerCheckout: owner,
  path,
  name: "t",
  start: Option.none(),
})
