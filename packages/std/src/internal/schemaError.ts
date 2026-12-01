// `Schema.SchemaError` lives here so that modules without Schema.ts, such as the runtime of
// standalone AOT codecs (CS-0002 standalone AOT codecs), throw the same class. Schema.ts re-exports
// it with its documentation.
import * as Data from "../Data.ts";
import { NodeInspectSymbol } from "../Inspectable.ts";
import * as Predicate from "../Predicate.ts";
import * as SchemaIssue from "../SchemaIssue.ts";
import { getStackTraceLimit, setStackTraceLimit } from "./stackTraceLimit.ts";

export const SchemaErrorTypeId = "~effect/Schema/SchemaError";

export function isSchemaError(u: unknown): u is SchemaError {
    return (
        Predicate.hasProperty(u, SchemaErrorTypeId) && u[SchemaErrorTypeId] === SchemaErrorTypeId
    );
}

export class SchemaError extends Data.TaggedError("SchemaError")<{
    readonly issue: SchemaIssue.Issue;
}> {
    readonly [SchemaErrorTypeId]: typeof SchemaErrorTypeId = SchemaErrorTypeId;
    constructor(issue: SchemaIssue.Issue) {
        const stackTraceLimit = getStackTraceLimit();
        setStackTraceLimit(0);
        try {
            super({ issue });
        } finally {
            setStackTraceLimit(stackTraceLimit);
        }
    }
    override get message() {
        return SchemaIssue.defaultFormatter(this.issue);
    }
    override toJSON() {
        return {
            _tag: this._tag,
            message: this.message,
        };
    }
    override [NodeInspectSymbol]() {
        return this.toJSON();
    }
    override toString() {
        return `SchemaError(${this.message})`;
    }
}
