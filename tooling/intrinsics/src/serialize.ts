/**
 * The manifest's text. Each array element and each small object is written on one line, so a
 * change to one export changes one entry; dprint, which owns the repository's JSON, then breaks
 * the lines that exceed its width, so the committed file is already formatted.
 */
import { spawnSync } from "node:child_process";

import type { Manifest } from "./manifest.ts";

import { manifestFile } from "./paths.ts";

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const definedEntries = (value: Readonly<Record<string, unknown>>) =>
    Object.entries(value).filter(([, entry]) => entry !== undefined);

const inline = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
    if (!isObject(value)) return JSON.stringify(value);
    const entries = definedEntries(value);
    if (entries.length === 0) return "{}";
    return `{ ${entries.map(([key, entry]) => `${JSON.stringify(key)}: ${inline(entry)}`).join(", ")} }`;
};

/** An array one element per line, an object holding arrays one key per line, else one line. */
const block = (value: unknown, indent: string): string => {
    const inner = `${indent}    `;
    if (Array.isArray(value)) {
        if (value.length === 0) return "[]";
        return `[\n${value.map(element => inner + inline(element)).join(",\n")}\n${indent}]`;
    }
    if (!isObject(value) || !Object.values(value).some(Array.isArray)) return inline(value);
    const lines = definedEntries(value).map(
        ([key, entry]) => `${inner}${JSON.stringify(key)}: ${block(entry, inner)}`,
    );
    return `{\n${lines.join(",\n")}\n${indent}}`;
};

export const serialize = (manifest: Manifest): string => {
    const { stdout, stderr, status, error } = spawnSync(
        "dprint",
        ["fmt", "--stdin", manifestFile],
        { input: `${block(manifest, "")}\n`, encoding: "utf8", maxBuffer: 1 << 28 },
    );
    if (error !== undefined) throw error;
    if (status !== 0) throw new Error(`dprint could not format the manifest: ${stderr}`);
    return stdout;
};
