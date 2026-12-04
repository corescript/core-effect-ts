/**
 * The nested record the Schema benchmarks decode, with 256 valid inputs and 256 invalid ones that
 * the benchmarks rotate through, so no single input's shape is all the decoder sees.
 */
import { Schema } from "effect";

export const Order = Schema.Struct({
    id: Schema.String,
    status: Schema.Literals(["pending", "paid", "shipped"]),
    total: Schema.Number,
    express: Schema.Boolean,
    note: Schema.optionalKey(Schema.String),
    customer: Schema.Struct({
        name: Schema.String,
        email: Schema.String,
        address: Schema.Struct({
            street: Schema.String,
            city: Schema.String,
            postcode: Schema.String,
        }),
    }),
    lines: Schema.Array(
        Schema.Struct({ sku: Schema.String, quantity: Schema.Number, price: Schema.Number }),
    ),
    tags: Schema.Array(Schema.String),
});

type OrderInput = typeof Order.Encoded;

export const inputCount = 256;

const statuses = ["pending", "paid", "shipped"] as const;

const lineCount = (index: number): number => 1 + (index % 4);

const validInput = (index: number): OrderInput => ({
    id: `order-${index}`,
    status: statuses[index % statuses.length] ?? "pending",
    total: index * 1.5,
    express: index % 2 === 0,
    ...(index % 3 === 0 ? { note: `note ${index}` } : {}),
    customer: {
        name: `Customer ${index}`,
        email: `customer${index}@example.com`,
        address: { street: `${index} Main Street`, city: "London", postcode: `N${index % 10} 1AA` },
    },
    lines: Array.from({ length: lineCount(index) }, (_, line) => ({
        sku: `sku-${index}-${line}`,
        quantity: 1 + line,
        price: 9.99,
    })),
    tags: Array.from({ length: index % 3 }, (_, tag) => `tag-${tag}`),
});

/** A valid input with one defect, at a depth that rotates from the root to an array element. */
const invalidInput = (index: number): unknown => {
    const input = validInput(index);
    const { customer } = input;
    switch (index % 8) {
        case 0:
            return { ...input, id: 42 };
        case 1:
            return { ...input, status: "lost" };
        case 2:
            return { ...input, express: "yes" };
        case 3:
            return { ...input, customer: customer.name };
        case 4:
            return { ...input, customer: { ...customer, address: { street: "1 Main Street" } } };
        case 5:
            return { ...input, lines: [...input.lines, { sku: "sku", quantity: "2", price: 1 }] };
        case 6:
            return { ...input, tags: [...input.tags, 7] };
        default:
            return null;
    }
};

export const validInputs: ReadonlyArray<unknown> = Array.from({ length: inputCount }, (_, index) =>
    validInput(index),
);

export const invalidInputs: ReadonlyArray<unknown> = Array.from(
    { length: inputCount },
    (_, index) => invalidInput(index),
);

/** The sum of `lines.length` over `decodes` decodes of the rotating valid inputs. */
export const linesDecoded = (decodes: number): number => {
    let lines = 0;
    for (let index = 0; index < decodes; index++) lines += lineCount(index % inputCount);
    return lines;
};
