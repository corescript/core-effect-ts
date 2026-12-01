/**
 * Emits one side's declarations with tsrs. Both sides share one configuration, the projection's own
 * build settings, so a difference in the output is a difference in the sources, never in the
 * emitter or its options.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { Side } from "./sides.ts";

import { outDirectory, repositoryDirectory } from "./paths.ts";

export const declarationDirectory = (side: Side): string => join(outDirectory, side.name);

/** tsconfig paths are relative to the file that names them, and the configs live in out/. */
const fromOut = (path: string): string => relative(outDirectory, path);

export const emitDeclarations = (side: Side): void => {
    const project = join(outDirectory, `${side.name}.tsconfig.json`);
    const config = {
        extends: fromOut(join(repositoryDirectory, "tsconfig.base.json")),
        compilerOptions: {
            noEmit: false,
            declaration: true,
            emitDeclarationOnly: true,
            // Upstream's sources name Node globals (`Buffer`, `node:assert`) that the web platform's
            // `lib` lacks. Checking types is `mise run typecheck`'s job, and skipping it changes no
            // emitted declaration.
            noCheck: true,
            rootDir: fromOut(side.sourceDirectory),
            outDir: fromOut(declarationDirectory(side)),
        },
        include: [fromOut(side.sourceDirectory)],
        exclude: [fromOut(join(side.sourceDirectory, "**/*.test.ts"))],
    };
    writeFileSync(project, `${JSON.stringify(config, null, 4)}\n`);
    const { status, error } = spawnSync("tsrs", ["--project", project], { stdio: "inherit" });
    if (error !== undefined) throw error;
    if (status !== 0) {
        throw new Error(`tsrs could not emit the ${side.label} declarations (exit ${status}).`);
    }
};
