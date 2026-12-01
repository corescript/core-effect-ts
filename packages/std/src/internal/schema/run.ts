// Runs a schema's root parser: the kernel side of SchemaParser's and Schema's entry points.
import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import * as CompilerRegistry from "./compilerRegistry.ts";
import { type Compiler, flatMap } from "./kernel.ts";
import * as InternalParser from "./parser.ts";

/** @internal */
export const normalCompiler: Compiler = ast => CompilerRegistry.resolve(ast).parser;

const getValue = (value: unknown): InternalParser.Result =>
    value === InternalParser.missing
        ? InternalParser.fail(new SchemaIssue.InvalidValue())
        : InternalParser.succeed(value);

/** Upstream's `parserResult`: what a root parser's step means for its caller. @internal */
export function parserStep(step: InternalParser.Step, input: unknown): InternalParser.Step {
    if (InternalParser.isSame(step)) return InternalParser.succeed(input);
    if (!InternalParser.isResult(step)) return flatMap(step, getValue);
    return step._tag === "Success" && step.value === InternalParser.missing
        ? getValue(InternalParser.missing)
        : step;
}

/** Upstream's `Effect.runSyncExit` for a step: a deferred step runs in the Effect adapter. @internal */
export function runStep(step: InternalParser.Step): InternalParser.Result {
    if (InternalParser.isResult(step)) return step;
    const adapter = InternalParser.effectAdapter();
    return adapter === undefined ? InternalParser.adapterNotLoaded() : adapter.runSync(step);
}

/** @internal */
export function parse(compiler: Compiler, ast: SchemaAST.AST) {
    let parser: InternalParser.Parser;
    return (input: unknown, options?: SchemaAST.ParseOptions): InternalParser.Step =>
        parserStep(
            (parser ??= compiler(ast))(input, options ?? SchemaAST.defaultParseOptions),
            input,
        );
}

/** @internal */
export function parseSync<T = unknown>(compiler: Compiler, ast: SchemaAST.AST) {
    const parser = parse(compiler, ast);
    return (input: unknown, options?: SchemaAST.ParseOptions): InternalParser.Result<T> =>
        runStep(parser(input, options)) as InternalParser.Result<T>;
}

/** @internal */
export function withParseOptions<T>(
    parse: (input: unknown, options?: SchemaAST.ParseOptions) => T,
    options?: SchemaAST.ParseOptions,
) {
    return options === undefined
        ? parse
        : (input: unknown, overrides?: SchemaAST.ParseOptions) =>
              parse(input, overrides ? { ...options, ...overrides } : options);
}
