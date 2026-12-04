/** The module vitest.conformance.config.ts generates for conformanceStandalone.test.ts. */
declare module "virtual:standalone-codecs" {
    /** The schema-json vectors; empty against `ORACLE_TARGET=effect`, which has no standalone codecs. */
    export const vectors: ReadonlyArray<{
        readonly id: string;
        readonly operation: string;
        readonly schema: unknown;
        readonly input: unknown;
        readonly errors?: "all";
        readonly expected: unknown;
    }>;
    /** `decode<n>`, `encode<n>` (Result) and `is<n>` for vector `n`, and the `protoAnnotated` regression. */
    export const codecs: Readonly<Record<string, (input: unknown, options?: object) => unknown>>;
}
