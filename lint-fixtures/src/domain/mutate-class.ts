export class Mutable {
  readonly values: Array<number> = []
  grow() {
    this.values.splice(0, 1)
  }
}
