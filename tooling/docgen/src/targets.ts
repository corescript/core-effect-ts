import type { Alias } from "vite";

import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export const repositoryDirectory = at("../../../");
export const docgenDirectory = at("../");

/**
 * Whose examples run: the projection's, or with `DOCS_TARGET=effect` upstream's own, from the
 * oracle's checkout at the pinned commit (`mise run oracle:fetch`), for the same modules. An
 * example that fails on both is a defect of the example, not of the projection.
 */
export const target = process.env.DOCS_TARGET === "effect" ? "effect" : "projection";

/** A package the examples import by name, and the directory of the sources it resolves to. */
interface Package {
    readonly name: string;
    readonly sources: string;
}

const upstream = join(repositoryDirectory, "tooling/oracle/upstream/packages");
const projectionSources = {
    std: "packages/std/src",
    vitest: "packages/vitest/src",
};

export const packages: ReadonlyArray<Package> =
    target === "effect"
        ? [
              { name: "effect", sources: join(upstream, "effect/src") },
              { name: "@effect/vitest", sources: join(upstream, "vitest/src") },
              // The doctest runtime compares values with the target's own `Equal`.
              { name: "@corescript/std", sources: join(upstream, "effect/src") },
          ]
        : [
              {
                  name: "@corescript/std",
                  sources: join(repositoryDirectory, projectionSources.std),
              },
              {
                  name: "@corescript/vitest",
                  sources: join(repositoryDirectory, projectionSources.vitest),
              },
          ];

/**
 * The documented source files, relative to the repository: every module of both packages, or for
 * the `effect` target upstream's counterpart of each.
 */
export const exampleFiles = (): ReadonlyArray<string> => {
    const files = globSync(
        Object.values(projectionSources).map(sources => `${sources}/**/*.ts`),
        { cwd: repositoryDirectory, exclude: ["**/*.test.ts"] },
    ).toSorted();
    if (target === "projection") return files;
    return files
        .map(file =>
            file
                .replace(
                    `${projectionSources.std}/`,
                    "tooling/oracle/upstream/packages/effect/src/",
                )
                .replace(
                    `${projectionSources.vitest}/`,
                    "tooling/oracle/upstream/packages/vitest/src/",
                ),
        )
        .filter(file => existsSync(join(repositoryDirectory, file)));
};

/**
 * A directory with an `index.ts` is a barrel subpath (`@corescript/std/schema`); every other
 * subpath names one module file, as the packages' `./*` exports do.
 */
const barrels = (sources: string): ReadonlyArray<string> =>
    readdirSync(sources, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && existsSync(join(sources, entry.name, "index.ts")))
        .map(entry => entry.name);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const aliases: ReadonlyArray<Alias> = packages.flatMap(({ name, sources }) => {
    const pattern = escapeRegExp(name);
    return [
        { find: new RegExp(`^${pattern}$`), replacement: join(sources, "index.ts") },
        ...barrels(sources).map(barrel => ({
            find: new RegExp(`^${pattern}/${barrel}$`),
            replacement: join(sources, barrel, "index.ts"),
        })),
        { find: new RegExp(`^${pattern}/(.*)$`), replacement: join(sources, "$1.ts") },
    ];
});

/** The same resolution as `aliases`, as TypeScript `paths`. */
export const paths: Record<string, ReadonlyArray<string>> = Object.fromEntries(
    packages.flatMap(({ name, sources }) => [
        [name, [join(sources, "index.ts")]],
        [`${name}/*`, [join(sources, "*.ts"), join(sources, "*", "index.ts")]],
    ]),
);

/** The LLMS.md topic sources: `ai-docs/src` of @corescript/std, without its `fixtures`. */
export const aiDocsDirectory = join(repositoryDirectory, "packages/std/ai-docs");

export const topicFiles = (): ReadonlyArray<string> =>
    globSync("src/**/*.ts", { cwd: aiDocsDirectory, exclude: ["**/fixtures/**"] })
        .map(file => join(aiDocsDirectory, file))
        .toSorted();

/** A topic that teaches @corescript/vitest is a test file itself; every other one is a program. */
export const isTestTopic = (file: string): boolean =>
    readFileSync(file, "utf8").includes('from "@corescript/vitest"');
