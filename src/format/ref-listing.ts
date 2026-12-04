// Decoder for the kept refs as `git for-each-ref` lists them with the
// format `%(refname)%00%(objectname)` (git-for-each-ref(1), "Field names";
// dogfood-8 owner rulings 5 and 6, dogfood-8a3 ruling 1): one line per ref,
// each its name and the object id it holds, separated by NUL. The format
// asks for no field that needs the object: git 2.50 lists a ref whose
// object is missing by name and id, yet fails the whole listing, exit 128,
// on a field such as `%(tree)`, so each ref's tree is resolved on its own
// and a missing object decodes here like any other id. A ref name can hold
// neither a NUL nor a newline (`git check-ref-format`), so the split is
// unambiguous. The decoder is strict: output that is not empty and not
// newline-terminated, or any line of another shape (a name outside the
// namespace, a missing field, an object id that is not one), makes the
// whole listing undecodable, never a shorter one.
import { Array as Arr, Result, Schema, String } from "effect"
import { Revision } from "../domain/ids.ts"
import { KeptRef } from "../domain/kept-points.ts"
import { NamedRef } from "../domain/kept-ref-reading.ts"

const refListingUndecodableClass = Schema.TaggedError<RefListingUndecodable>()
/** A listing that does not decode, with the reason. */
export class RefListingUndecodable extends refListingUndecodableClass(
  "RefListingUndecodable",
  {
    reason: Schema.String,
  },
) {}

/** The byte that ends every line. */
const lineEnd = "\n"

/** The byte between a line's fields. */
const fieldSeparator = "\0"

/** One line's two fields: the name and the object id it holds. */
const RefLine = Schema.Tuple([KeptRef, Revision])

/**
 * Decodes `for-each-ref`'s stdout into its refs, in git's order (sorted
 * by name); empty output is no refs. Whether each object exists is not
 * known here. Fails with {@link RefListingUndecodable} when the output
 * does not end in a newline or a line is not a kept ref's name and an
 * object id.
 */
export const decodeRefListing = (
  output: string,
): Result.Result<ReadonlyArray<NamedRef>, RefListingUndecodable> =>
  String.isEmpty(output) || String.endsWith(lineEnd)(output)
    ? Result.mapBoth(
        decodeLines(
          Arr.map(
            Arr.dropRight(String.split(output, lineEnd), 1),
            String.split(fieldSeparator),
          ),
        ),
        {
          onFailure: (issue) =>
            new RefListingUndecodable({ reason: issue.message }),
          onSuccess: Arr.map(namedOf),
        },
      )
    : Result.fail(
        new RefListingUndecodable({
          reason: "the output does not end in a newline",
        }),
      )

const decodeLines = Schema.decodeUnknownResult(Schema.Array(RefLine))

/** The named ref of one decoded line. */
const namedOf = ([ref, object]: typeof RefLine.Type): NamedRef =>
  new NamedRef({ ref, object })
