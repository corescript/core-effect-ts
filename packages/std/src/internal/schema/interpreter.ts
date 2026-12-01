import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import { type Compiler, compileNode, flatMap } from "./kernel.ts";
import * as InternalParser from "./parser.ts";

type Parser = InternalParser.Parser;
type Step = InternalParser.Step;

type ApplyTransformation = (
    result: Step,
    current: unknown,
    options: SchemaAST.ParseOptions,
) => Step;

const flatMapTransformation = (result: Step, current: unknown, f: (value: unknown) => Step): Step =>
    InternalParser.isSame(result) ? f(current) : flatMap(result, f);

const fromOptionalEffect = (effect: unknown): Step =>
    flatMap(InternalParser.fromEffect(effect), option =>
        InternalParser.fromOption(option as Parameters<typeof InternalParser.fromOption>[0]),
    );

function compileTransformation(
    transformation: SchemaAST.Link["transformation"],
): ApplyTransformation {
    const apply = compileTransformationUnsafe(transformation);
    return (result, current, options) => {
        try {
            return apply(result, current, options);
        } catch (error) {
            return InternalParser.die(error);
        }
    };
}

function compileTransformationUnsafe(
    transformation: SchemaAST.Link["transformation"],
): ApplyTransformation {
    if (transformation._tag === "Middleware") {
        return (result, current, options) =>
            InternalParser.withAdapter(adapter =>
                fromOptionalEffect(
                    transformation.decode(adapter.toOptionEffect(result, current), options),
                ),
            );
    }

    const getter = transformation.decode;
    switch (getter._tag) {
        case "Passthrough":
            return (result, current) =>
                InternalParser.isSame(result) ? InternalParser.succeed(current) : result;
        case "Transform": {
            const transform = (value: unknown) =>
                value === InternalParser.missing
                    ? InternalParser.missingResult
                    : InternalParser.succeed(getter.transform(value));
            return (result, current) => flatMapTransformation(result, current, transform);
        }
        case "TransformOptional": {
            const transform = (value: unknown) =>
                InternalParser.fromOption(getter.transform(InternalParser.toOption(value)));
            return (result, current) => flatMapTransformation(result, current, transform);
        }
        case "TransformEffect":
            return (result, current, options) =>
                flatMapTransformation(result, current, value =>
                    value === InternalParser.missing
                        ? InternalParser.missingResult
                        : InternalParser.fromEffect(getter.transform(value, options)),
                );
        case "TransformOptionalEffect":
            return (result, current, options) =>
                flatMapTransformation(result, current, value =>
                    fromOptionalEffect(getter.transform(InternalParser.toOption(value), options)),
                );
    }
}

/**
 * Wraps the schema failures of `result` in `Encoding` issues. Upstream does it with
 * `Effect.catchCause`, which defers even a failure; so does the kernel once the Effect adapter is
 * loaded, which keeps Effect APIs exactly as lazy as upstream. Without the adapter only
 * synchronous APIs exist, and they cannot tell the eager failure apart.
 *
 * @internal
 */
export const wrapEncoding = (
    ast: SchemaAST.AST,
    input: unknown,
    options: SchemaAST.ParseOptions,
    result: InternalParser.Failure | InternalParser.Deferred,
): Step => {
    const wrap = (issue: SchemaIssue.Issue) => new SchemaIssue.Encoding(ast, issue, input, options);
    const adapter = InternalParser.effectAdapter();
    if (adapter !== undefined) return adapter.mapIssuesLazily(result, wrap);
    return InternalParser.isResult(result)
        ? InternalParser.mapIssues(result, wrap)
        : InternalParser.adapterNotLoaded();
};

function makeConstructorParser(
    descriptor: SchemaAST.ConstructorDescriptor,
    compile: Compiler,
): Parser {
    const transform = compileTransformation(descriptor.link.transformation);
    let sourceParser: Parser;
    return (input, options) => {
        if (input === InternalParser.missing) return InternalParser.missingResult;
        if (descriptor.isConstructed(input)) return InternalParser.same;
        const result = (sourceParser ??= compile(descriptor.link.to))(input, options);
        return transform(result, input, options);
    };
}

function withDefault(ast: SchemaAST.AST, parser: Parser): Parser {
    const defaultValue = ast.context!.constructorDefault!;
    return (input, options) => {
        if (input !== InternalParser.missing && input !== undefined) return parser(input, options);
        const result = InternalParser.fromEffect(defaultValue);
        if (InternalParser.isResult(result) && result._tag === "Success") {
            const local = parser(result.value, options);
            return InternalParser.isSame(local) ? result : local;
        }
        return flatMap(wrapEncoding(ast, input, options, result), value => {
            const local = parser(value, options);
            return InternalParser.isSame(local) ? InternalParser.succeed(value) : local;
        });
    };
}

/** @internal */
export function compileField(ast: SchemaAST.AST, compile: Compiler): Parser {
    const parser = compile(ast);
    return ast.context?.constructorDefault === undefined ? parser : withDefault(ast, parser);
}

const checksResult = (
    ast: SchemaAST.AST,
    checks: SchemaAST.Checks,
    value: unknown,
    options: SchemaAST.ParseOptions,
): InternalParser.Result => {
    const issues = SchemaAST.collectIssues(checks, value, undefined, ast, options);
    return issues
        ? InternalParser.fail(new SchemaIssue.Composite(ast, issues, value, options))
        : InternalParser.succeed(value);
};

/** @internal */
export function compile(
    ast: SchemaAST.AST,
    compile: Compiler,
    compileField?: Compiler,
    base?: Parser,
    specialize?: (local: Parser) => Parser,
): Parser {
    if (ast._tag === "Declaration") {
        // Declaration callbacks can create public parsers for their type parameters.
        // Register those ASTs with the same resolver before invoking the callback.
        for (const parameter of ast.typeParameters) compile(parameter);
    }
    // Construction supplies compileField for parent-owned defaults. Its presence
    // also selects the constructor semantics of declarations and Unions.
    const descriptor = compileField ? SchemaAST.getConstructorDescriptor(ast) : undefined;
    const parser = descriptor
        ? makeConstructorParser(descriptor, compile)
        : (base ?? compileNode(ast, compile, compileField));
    const checks = ast.checks;
    const links = ast.encoding;
    const transformations = links?.map(link => compileTransformation(link.transformation));
    const encodingChecks: SchemaAST.Checks | undefined = (
        ast as { encodingChecks?: SchemaAST.Checks }
    ).encodingChecks;
    if (!links && !checks && !encodingChecks) {
        return parser;
    }
    let encodingParsers: ReadonlyArray<Parser> | undefined;
    const parseChecks: Parser = (input, options) => {
        // Keep lazy child compilation outside the callback exception boundary.
        let result = parser(input, options);
        try {
            if (encodingChecks && !options.disableChecks) {
                if (InternalParser.isResult(result)) {
                    if (result._tag === "Success") {
                        const output = InternalParser.isSame(result) ? input : result.value;
                        if (input !== InternalParser.missing && output !== InternalParser.missing) {
                            const issues = SchemaAST.collectIssues(
                                encodingChecks,
                                input,
                                undefined,
                                ast,
                                options,
                            );
                            if (issues) {
                                result = InternalParser.fail(
                                    new SchemaIssue.Composite(ast, issues, input, options),
                                );
                            }
                        }
                    }
                } else {
                    const pending = result;
                    result = InternalParser.withAdapter(adapter =>
                        adapter.flatMap(pending, value => {
                            if (
                                input !== InternalParser.missing &&
                                value !== InternalParser.missing
                            ) {
                                const issues = SchemaAST.collectIssues(
                                    encodingChecks,
                                    input,
                                    undefined,
                                    ast,
                                    options,
                                );
                                if (issues) {
                                    return InternalParser.fail(
                                        new SchemaIssue.Composite(ast, issues, input, options),
                                    );
                                }
                            }
                            return InternalParser.succeed(value);
                        }),
                    );
                }
            }

            if (checks && !options.disableChecks) {
                if (InternalParser.isResult(result)) {
                    if (result._tag === "Success") {
                        const value = InternalParser.isSame(result) ? input : result.value;
                        if (value === InternalParser.missing) return result;
                        const issues = SchemaAST.collectIssues(
                            checks,
                            value,
                            undefined,
                            ast,
                            options,
                        );
                        if (issues) {
                            result = InternalParser.fail(
                                new SchemaIssue.Composite(ast, issues, value, options),
                            );
                        }
                    }
                } else {
                    const pending = result;
                    result = InternalParser.withAdapter(adapter =>
                        adapter.flatMap(pending, value =>
                            value !== InternalParser.missing
                                ? checksResult(ast, checks, value, options)
                                : InternalParser.succeed(value),
                        ),
                    );
                }
            }

            return result;
        } catch (error) {
            return InternalParser.die(error);
        }
    };
    const parseLocal = specialize === undefined ? parseChecks : specialize(parseChecks);
    if (!links) {
        return parseLocal;
    }
    return (input: unknown, options: SchemaAST.ParseOptions) => {
        const parsers = (encodingParsers ??= links.map(link => compile(link.to)));
        let current = input;
        let result = parsers[parsers.length - 1](input, options);
        for (let i = links.length - 1; i >= 0; i--) {
            result = transformations![i](result, current, options);
            if (i !== 0) {
                const next = parsers[i - 1];
                if (InternalParser.isResult(result) && result._tag === "Success") {
                    current = result.value;
                    result = next(current, options);
                } else {
                    result = flatMap(result, value => {
                        const nextResult = next(value, options);
                        return InternalParser.isSame(nextResult)
                            ? InternalParser.succeed(value)
                            : nextResult;
                    });
                }
            }
        }
        if (InternalParser.isResult(result) && result._tag === "Success") {
            const local = parseLocal(result.value, options);
            return InternalParser.isSame(local) ? result : local;
        }
        return flatMap(wrapEncoding(ast, input, options, result), value => {
            const local = parseLocal(value, options);
            return InternalParser.isSame(local) ? InternalParser.succeed(value) : local;
        });
    };
}
