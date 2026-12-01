/**
 * A declaration's canonical form: its syntax tree without positions, raw spellings or comments,
 * parsed without parentheses. Formatting, quote style (of literals and of property names), numeric
 * spelling, redundant parentheses, trailing commas and semicolons cannot tell two declarations
 * apart; anything else can.
 */

/** `raw` is a literal's spelling; `cooked` and `value` hold what it means. */
const ignoredKeys: Readonly<Record<string, true>> = {
    start: true,
    end: true,
    range: true,
    loc: true,
    raw: true,
    parent: true,
};

/** A non-computed property or enum member name: `"Type": T` and `Type: T` declare one property. */
const propertyName = (node: unknown): string | undefined => {
    if (typeof node !== "object" || node === null || !("type" in node)) return undefined;
    if (node.type === "Identifier" && "name" in node && typeof node.name === "string") {
        return node.name;
    }
    if (node.type !== "Literal" || !("value" in node)) return undefined;
    const { value } = node;
    return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
};

export const canonical = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (typeof value === "bigint") return `${value}n`;
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
    const named = "computed" in value && value.computed === false;
    const fields = Object.entries(value)
        .filter(([key]) => ignoredKeys[key] !== true)
        .map(([key, field]) => {
            const name = named && (key === "key" || key === "id") ? propertyName(field) : undefined;
            return `${key}:${name === undefined ? canonical(field) : `name(${JSON.stringify(name)})`}`;
        });
    return `{${fields.join(",")}}`;
};

/** Every identifier a tree mentions: a superset of the local declarations it depends on. */
export const mentionedNames = (value: unknown, names: Set<string> = new Set()): Set<string> => {
    if (Array.isArray(value)) {
        for (const item of value) mentionedNames(item, names);
    } else if (value !== null && typeof value === "object") {
        if ("type" in value && value.type === "Identifier" && "name" in value) {
            if (typeof value.name === "string") names.add(value.name);
        }
        for (const [key, field] of Object.entries(value)) {
            if (key !== "parent") mentionedNames(field, names);
        }
    }
    return names;
};
