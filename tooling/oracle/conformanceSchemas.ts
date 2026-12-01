/**
 * Builds the schema a schema-json vector describes, as the conformance suite's own runner does
 * (conformance/oracle-effect-4/src/vectors/schema.ts), from a given `Schema` module: the
 * standalone codec run compiles the vectors with one copy of the projection and checks them with
 * another.
 */
import type * as SchemaModule from "effect/Schema";

type Check =
    | { check: "minLength" | "maxLength" | "greaterThan" | "lessThan"; value: number }
    | { check: "int" };

export type Description = { checks?: Array<Check> } & (
    | { type: "String" | "Number" | "Boolean" | "NumberFromString" | "FiniteFromString" }
    | { type: "Literal"; literal: string | number | boolean }
    | { type: "Array"; items: Description }
    | { type: "Tuple"; elements: Array<Description> }
    | { type: "Struct"; fields: { [key: string]: Description }; optionalKeys?: Array<string> }
    | { type: "Union"; members: Array<Description> }
    | { type: "NullOr"; member: Description }
    | { type: "Record"; value: Description }
);

type AnySchema = SchemaModule.Codec<any, any>;

export const buildSchema = (Schema: typeof SchemaModule, description: Description): AnySchema => {
    const filter = (check: Check) => {
        switch (check.check) {
            case "minLength":
                return Schema.isMinLength(check.value);
            case "maxLength":
                return Schema.isMaxLength(check.value);
            case "greaterThan":
                return Schema.isGreaterThan(check.value);
            case "lessThan":
                return Schema.isLessThan(check.value);
            case "int":
                return Schema.isInt();
        }
    };
    const base = (node: Description): AnySchema => {
        switch (node.type) {
            case "String":
            case "Number":
            case "Boolean":
            case "NumberFromString":
            case "FiniteFromString":
                return Schema[node.type];
            case "Literal":
                return Schema.Literal(node.literal);
            case "Array":
                return Schema.Array(schema(node.items));
            case "Tuple":
                return Schema.Tuple(node.elements.map(schema));
            case "Struct": {
                const optional = new Set(node.optionalKeys);
                const fields: { [key: string]: AnySchema | SchemaModule.optionalKey<AnySchema> } =
                    {};
                for (const [key, field] of Object.entries(node.fields)) {
                    fields[key] = optional.has(key)
                        ? Schema.optionalKey(schema(field))
                        : schema(field);
                }
                return Schema.Struct(fields);
            }
            case "Union":
                return Schema.Union(node.members.map(schema));
            case "NullOr":
                return Schema.NullOr(schema(node.member));
            case "Record":
                return Schema.Record(Schema.String, schema(node.value));
        }
    };
    const schema = (node: Description): AnySchema => {
        const codec = base(node);
        const [first, ...rest] = (node.checks ?? []).map(filter);
        return first === undefined ? codec : codec.check(first, ...rest);
    };
    return schema(description);
};
