// The installed documentation, where a coding agent finds it in node_modules/@corescript/ui-cell/:
// README.md, INDEX.md pinned to the installed version, and every guide INDEX.md links.
const { readFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

const read = specifier => readFileSync(require.resolve(specifier), "utf8");
const { version } = require("@corescript/ui-cell/package.json");

const index = read("@corescript/ui-cell/INDEX.md");
if (!index.includes(`@corescript/ui-cell@${version}`)) {
    throw new Error(`INDEX.md: not pinned to the installed @corescript/ui-cell@${version}`);
}
const guides = [...index.matchAll(/\]\((?:\.\/)?(guides\/[^)#\s]+\.md)/g)].map(link => link[1]);
if (guides.length === 0) {
    throw new Error("INDEX.md: links no guide");
}
for (const guide of guides) {
    read(`@corescript/ui-cell/${guide}`);
}

const readme = readFileSync(
    join(dirname(require.resolve("@corescript/ui-cell/package.json")), "README.md"),
    "utf8",
);
if (!readme.includes("INDEX.md")) {
    throw new Error("README.md: does not point to INDEX.md");
}
