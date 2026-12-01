import { execFileSync } from "node:child_process";
import { availableParallelism, cpus, platform, release, totalmem } from "node:os";

import { benchmarksDirectory } from "../paths.ts";

/** What the measurements ran on, recorded beside them. */
export interface Environment {
    readonly node: string;
    readonly v8: string;
    readonly os: string;
    readonly cpu: string;
    readonly cores: number;
    readonly memoryBytes: number;
    readonly commit: string;
    /** Whether the working tree differed from `commit`. */
    readonly dirty: boolean;
}

const git = (...args: ReadonlyArray<string>): string =>
    execFileSync("git", args, { cwd: benchmarksDirectory, encoding: "utf8" }).trim();

export const environment = (): Environment => ({
    node: process.version,
    v8: process.versions.v8,
    os: `${platform()} ${release()} ${process.arch}`,
    cpu: cpus()[0]?.model ?? "unknown",
    cores: availableParallelism(),
    memoryBytes: totalmem(),
    commit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain").length > 0,
});
