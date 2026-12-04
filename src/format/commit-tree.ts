// Decoder for the tree a commit records, from the raw commit `git cat-file
// commit <commit>` prints (git-cat-file(1); gitformat-commit, "the tree
// header"): the header's first line is `tree <id>`. Git prints the commit
// object as stored and never reads the tree object, so a commit whose tree
// object is missing still gives the id it records (dogfood-8a4 F2), where
// `rev-parse <commit>^{tree}` would need the tree object itself. The
// decoder is strict: output whose first line is not `tree` and one object
// id is undecodable, never a guess.
import {
  Array as Arr,
  Option,
  Result,
  Schema,
  SchemaTransformation,
  String,
} from "effect"
import { Revision } from "../domain/ids.ts"

const commitTreeUndecodableClass = Schema.TaggedError<CommitTreeUndecodable>()
/** A raw commit whose tree does not decode, with the reason. */
export class CommitTreeUndecodable extends commitTreeUndecodableClass(
  "CommitTreeUndecodable",
  {
    reason: Schema.String,
  },
) {}

/** The byte that ends each header line. */
const lineEnd = "\n"

/** How the first header line of a commit begins, before the tree's id. */
const treeHeader = "tree "

/** The number of characters in {@link treeHeader}. */
const treeHeaderLength = 5

/** The first line of a commit, `tree <id>`, decoded to the id. */
const TreeLine = Schema.String.check(Schema.isStartingWith(treeHeader)).pipe(
  Schema.decodeTo(
    Revision,
    SchemaTransformation.transform({
      decode: String.slice(treeHeaderLength),
      encode: (tree: string) => `${treeHeader}${tree}`,
    }),
  ),
)

/**
 * The tree id the raw commit `output` records on its first line, whether
 * the tree object exists or not. Fails with {@link CommitTreeUndecodable}
 * when the output has no lines that end in a newline or its first line is
 * not `tree` and one object id.
 */
export const decodeCommitTree = (
  output: string,
): Result.Result<Revision, CommitTreeUndecodable> =>
  Option.match(
    Option.filter(Arr.head(String.split(output, lineEnd)), () =>
      String.includes(lineEnd)(output),
    ),
    {
      onNone: () =>
        Result.fail(
          new CommitTreeUndecodable({
            reason: "the commit has no header line",
          }),
        ),
      onSome: (line) =>
        Result.mapError(
          decodeTreeLine(line),
          (issue) => new CommitTreeUndecodable({ reason: issue.message }),
        ),
    },
  )

const decodeTreeLine = Schema.decodeUnknownResult(TreeLine)
