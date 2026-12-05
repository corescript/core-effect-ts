// A CommonJS consumer: the ESM-only build loads through require(esm) in Node 22.12 and later.
const { Cell } = require("@corescript/ui-cell");
const CellModule = require("@corescript/ui-cell/Cell");

if (CellModule !== Cell) {
    throw new Error("require: the Cell subpath and the barrel's Cell are different modules");
}
if (typeof Cell.make !== "function" || !Cell.isEscalated({ [Cell.EscalatedSymbol]: true })) {
    throw new Error("require: Cell.make or Cell.isEscalated is missing");
}
