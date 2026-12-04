// The project has no Node type package; this declares the one `Buffer`
// call the bounded-collector test uses (dogfood-15 review 3, F1): `spawn`
// under Bun 1.3.6 emits `Buffer` chunks, whose `slice` is a view on the
// chunk's allocation rather than a copy, so the test delivers a real one.
declare module "node:buffer" {
  /** A Node byte array: a `Uint8Array` whose `slice` shares its allocation, as
   * `subarray` does. */
  export type Buffer = Uint8Array<ArrayBuffer>
  /** The `Buffer` constructor's static side, as far as the tests use it. */
  export const Buffer: {
    /** A new buffer of `size` bytes, each set to `fill`. */
    alloc(size: number, fill: number): Buffer
  }
}
