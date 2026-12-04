/**
 * The JSDoc examples that do not run, and why. An example is skipped only when it imports a module
 * CS-0002 defers or does not cover: @corescript/std carries some of their sources for covered
 * modules' internal use, but its exports refuse them, so a user could not write the example. An
 * example is never skipped for failing.
 */

const stm = "Deferred by CS-0002: software transactional memory (Tx* modules).";

/** The CS-0002 reason for each module or module family, by its name or subpath. */
const deferred: Record<string, string> = {
    crypto: "Deferred by CS-0002: specialized subpaths (crypto).",
    encoding: "Deferred by CS-0002: specialized subpaths (encoding).",
    http: "Deferred by CS-0002: networking and APIs (http).",
    net: "Deferred by CS-0002: networking and APIs (net).",
    persistence: "Deferred by CS-0002: persistence and databases (persistence).",
    reactivity: "Deferred by CS-0002: user interfaces and reactivity (reactivity).",
    sql: "Deferred by CS-0002: persistence and databases (sql).",
    TxRef: stm,
    IgnoreFile: "Not among the modules CS-0002 covers (IgnoreFile).",
};

const subpathImport = /\bfrom\s+["'](?:@corescript\/std|effect)\/([^/"']+)["']/g;
const rootImport =
    /\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s+["'](?:@corescript\/std|effect)["']/g;

/** The modules an example imports, as subpaths or as names from the root barrel. */
const importedModules = (source: string): ReadonlyArray<string> => [
    ...Array.from(source.matchAll(subpathImport), ([, subpath]) => subpath ?? ""),
    ...Array.from(source.matchAll(rootImport)).flatMap(([, names]) =>
        (names ?? "").split(",").map(
            name =>
                name
                    .replace(/^\s*type\s+/, "")
                    .split(/\s+as\s+/)[0]
                    ?.trim() ?? "",
        ),
    ),
];

export const skipReason = (source: string): string | undefined =>
    importedModules(source)
        .map(module => deferred[module])
        .find(reason => reason !== undefined);
