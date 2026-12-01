// Adapted from upstream Effect's `packages/effect/typetest/schema/SchemaCompiler.tst.ts` at commit
// ddc5b589c6 (MIT; see ../../../THIRD_PARTY_NOTICES.md).
//
// Removed: "SchemaCompiler > enable", which needs SchemaJITCompiler (DEV-001).
import { Effect, Schema } from "effect";
import { SchemaCompiler } from "effect/schema";
import { describe, expect, it } from "tstyche";

describe("SchemaCompiler", () => {
    it("set", () => {
        const decoder = {
            is: (input, _options) => typeof input === "string",
            decode: (input, _options) =>
                typeof input === "string" ? input : SchemaCompiler.invalid,
            make: (input, _options) => (typeof input === "string" ? input : SchemaCompiler.invalid),
            decodeEffect: (input, _options) => Effect.succeed(input),
            makeEffect: (input, _options) => Effect.succeed(input),
        } satisfies SchemaCompiler.CompiledDecoder;

        expect(SchemaCompiler.set(Schema.String.ast, decoder)).type.toBe<void>();
        expect(SchemaCompiler.set).type.toBeCallableWith(Schema.String.ast, {
            decodeEffect: Effect.succeed,
        });
        expect(SchemaCompiler.set).type.not.toBeCallableWith(Schema.String.ast, {
            makeEffect: Effect.succeed,
        });
    });
});
