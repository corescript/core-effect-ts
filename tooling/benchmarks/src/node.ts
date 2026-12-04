import { spawnSync } from "node:child_process";

/** Runs an ES module with this Node and returns its stdout, failing on any non-zero exit. */
export const runModule = (file: string, args: ReadonlyArray<string> = []): string => {
    const result = spawnSync(process.execPath, [file, ...args], {
        encoding: "utf8",
        timeout: 60_000,
    });
    if (result.error !== undefined) throw result.error;
    if (result.status !== 0) {
        const exit = result.status ?? result.signal;
        throw new Error(`node ${file} exited with ${exit}:\n${result.stderr}`);
    }
    return result.stdout;
};
