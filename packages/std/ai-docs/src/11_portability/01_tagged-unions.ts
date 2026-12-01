/**
 * @title Tagged unions instead of Data.taggedEnum (PORT-001)
 *
 * `Data.taggedEnum` synthesizes its constructors with a `Proxy` from a type
 * alone. Define the union with `Schema.TaggedUnion`, which also validates and
 * matches its cases, or write the constructors out.
 */
import { Data, Schema } from "@corescript/std";

// JavaScript-only: refused in portable code.
type LegacyHttpError = Data.TaggedEnum<{
    BadRequest: { readonly message: string };
    NotFound: { readonly url: string };
}>;
const Legacy = Data.taggedEnum<LegacyHttpError>();
Legacy.NotFound({ url: "/missing" }); // => { _tag: "NotFound", url: "/missing" }

// Portable: one schema per case.
export const HttpError = Schema.TaggedUnion({
    BadRequest: { message: Schema.String },
    NotFound: { url: Schema.String },
});
export type HttpError = typeof HttpError.Type;

// `make` adds the `_tag`, and `match` handles every case.
const notFound = HttpError.cases.NotFound.make({ url: "/missing" });
HttpError.match(notFound, {
    BadRequest: error => error.message,
    NotFound: error => `${error.url} not found`,
}); // => "/missing not found"

// The schema validates untrusted input too.
Schema.is(HttpError)({ _tag: "NotFound", url: "/a" }); // => true

// Portable too: explicit constructors.
export const HttpErrors = {
    BadRequest: (message: string): HttpError => ({ _tag: "BadRequest", message }),
    NotFound: (url: string): HttpError => ({ _tag: "NotFound", url }),
};
HttpErrors.NotFound("/missing"); // => notFound
