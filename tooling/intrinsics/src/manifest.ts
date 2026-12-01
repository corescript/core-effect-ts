/**
 * Builds corescript-intrinsics.json: every export of every public module of @corescript/std
 * (members of exported namespaces included) with its kind, its overloads and `dual` pairing, the
 * barrels' own exports, the nominal factory allowlist and the portability ledger. Every way the
 * source breaks CS-0002 Part A's contract is collected as a problem.
 */
import { readFileSync } from "node:fs";

import type { Hop, Resolved } from "./program.ts";

import { loadBaseline } from "./baseline.ts";
import {
    factories,
    jsOnlyExports,
    portabilityRules,
    runtimeModules,
    type Factory,
    type JsOnlyExport,
    type PortabilityEntry,
} from "./contract.ts";
import { classifyDual, type Dual } from "./dual.ts";
import { createDualFinder } from "./implementation.ts";
import { declarationDirectory, sourceDirectory, upstreamPinFile } from "./paths.ts";
import { createProgram } from "./program.ts";
import { loadPublicSurface, type PublicModule } from "./publicModules.ts";
import { createShapes } from "./shape.ts";

export type Kind = "function" | "factory" | "class" | "value" | "type" | "namespace";

export interface Intrinsic {
    readonly id: string;
    readonly module: string;
    /** The export name; `Namespace.member` for a member of an exported namespace. */
    readonly export: string;
    readonly kind: Kind;
    /** Set when a value export also declares an interface, type alias or namespace of its name. */
    readonly type?: true | undefined;
    /** The number of declared call signatures of a function or factory. */
    readonly overloads?: number | undefined;
    readonly dual?: Dual | undefined;
    /** The CS-0002 ledger ID of a `@corescript-js-only` export. */
    readonly jsOnly?: string | undefined;
    /** The ID this export re-exports; its kind is the target's, and the target carries the rest. */
    readonly aliasOf?: string | undefined;
}

export interface ModuleRecord {
    readonly name: string;
    readonly specifier: string;
    readonly barrel: string;
    /** One of CS-0002's runtime modules, which host runtimes implement natively. */
    readonly runtime: boolean;
}

export interface BarrelAlias {
    readonly specifier: string;
    readonly export: string;
    readonly id: string;
}

export interface Manifest {
    readonly format: "corescript-intrinsics";
    readonly formatVersion: number;
    readonly documentation: string;
    readonly idScheme: string;
    readonly package: { readonly name: string; readonly version: string };
    readonly upstream: {
        readonly name: string;
        readonly version: string;
        readonly repository: string;
        readonly commit: string;
    };
    readonly modules: ReadonlyArray<ModuleRecord>;
    readonly aliases: ReadonlyArray<BarrelAlias>;
    readonly factories: ReadonlyArray<Factory>;
    readonly portability: {
        readonly jsOnly: ReadonlyArray<JsOnlyExport>;
        readonly rules: ReadonlyArray<PortabilityEntry>;
    };
    readonly intrinsics: ReadonlyArray<Intrinsic>;
}

export interface BuiltManifest {
    readonly manifest: Manifest;
    readonly problems: ReadonlyArray<string>;
    /** The `dual` exports baseline.json records as short of a data-first or data-last overload. */
    readonly baselined: ReadonlyArray<string>;
}

interface UpstreamPin {
    readonly repository: string;
    readonly commit: string;
    readonly effect: string;
}

const jsOnlyTag = /@corescript-js-only\s+(PORT-\d{3})/g;

const byId = (a: { readonly id: string }, b: { readonly id: string }): number =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export const buildManifest = (): BuiltManifest => {
    // Exports, implementations and JSDoc come from the sources; kinds and overloads from the
    // declarations a native backend reads, where every value's type is written out.
    const program = createProgram({ directory: sourceDirectory, lang: "ts" });
    const declarations = createProgram({ directory: declarationDirectory, lang: "dts" });
    const shapes = createShapes(declarations);
    const dualOf = createDualFinder(program);
    const surface = loadPublicSurface(program);
    const problems = [...surface.problems];
    const publicByPath = new Map(surface.modules.map(module => [module.path, module]));
    const factoryIds = new Set(factories.map(factory => factory.id));
    const jsOnlyById = new Map(jsOnlyExports.map(entry => [entry.id, entry]));
    const intrinsics: Array<Intrinsic> = [];
    const shortfalls = new Map<string, ReadonlyArray<string>>();

    const idOf = (hop: Hop): string | undefined => {
        const module = publicByPath.get(hop.path);
        return module === undefined ? undefined : `${module.name}.${hop.name}`;
    };

    /**
     * One export: `source` is its resolution in the sources, `declared` in the declarations, and
     * `via` the first other public module the source resolution passed through.
     */
    const describe = (
        module: PublicModule,
        exportPath: string,
        source: Resolved | undefined,
        declared: Resolved | undefined,
        via: Hop | undefined,
    ): void => {
        const id = `${module.name}.${exportPath}`;
        const common = { id, module: module.name, export: exportPath };
        if (source === undefined || declared === undefined) {
            problems.push(`${id} does not resolve to a declaration in std's src and dist/esm`);
            return;
        }
        const aliasOf = via === undefined ? undefined : idOf(via);
        if (source.kind === "namespace") {
            const target = publicByPath.get(source.path);
            intrinsics.push({ ...common, kind: "namespace", aliasOf: target?.name ?? aliasOf });
            if (target !== undefined || aliasOf !== undefined) return;
            for (const name of program.exportNames(source.path)) {
                describeExport(module, source.path, name, `${exportPath}.${name}`);
            }
            return;
        }
        if (declared.kind !== "declared") {
            problems.push(`${id} is a namespace in dist/esm but a declaration in src`);
            return;
        }
        const shape = shapes.shapeOf(declared);
        const { value } = shape;
        const signatures = value?.kind === "function" ? value.signatures : undefined;
        const implementation = aliasOf === undefined ? dualOf(source) : undefined;
        const classified =
            implementation === undefined ? undefined : classifyDual(implementation, signatures);
        if (classified !== undefined && classified.shortfalls.length > 0) {
            shortfalls.set(id, classified.shortfalls);
        }
        const isFactory = factoryIds.has(id);
        if (isFactory && value?.kind !== "function" && value?.kind !== "class") {
            problems.push(`allowlisted factory ${id} is neither callable nor constructible`);
        }
        intrinsics.push({
            ...common,
            kind: isFactory
                ? "factory"
                : (value?.kind ?? (shape.declaresType ? "type" : "namespace")),
            type:
                value !== undefined && (shape.declaresType || shape.namespaces.length > 0)
                    ? true
                    : undefined,
            overloads: aliasOf === undefined ? signatures?.length : undefined,
            dual: classified?.dual,
            jsOnly: jsOnlyById.get(id)?.port,
            aliasOf,
        });
        if (aliasOf !== undefined) return;
        for (const members of shape.namespaces) {
            for (const [name, binding] of members.exports) {
                describe(
                    module,
                    `${exportPath}.${name}`,
                    program.member(source, name),
                    declarations.resolveBinding(declared.module, members, binding),
                    undefined,
                );
            }
        }
    };

    const describeExport = (
        module: PublicModule,
        from: string,
        name: string,
        exportPath: string,
    ): void => {
        const trail: Array<Hop> = [];
        const source = program.exportOf(from, name, trail);
        const via = trail.find(hop => hop.path !== module.path && publicByPath.has(hop.path));
        describe(module, exportPath, source, declarations.exportOf(from, name), via);
    };

    const tagged = new Map<string, string>();
    for (const module of surface.modules) {
        for (const name of program.exportNames(module.path)) {
            describeExport(module, module.path, name, name);
        }
        for (const [name, binding] of program.module(module.path).scope.exports) {
            for (const [, port] of binding.doc?.matchAll(jsOnlyTag) ?? []) {
                if (port !== undefined) tagged.set(`${module.name}.${name}`, port);
            }
        }
    }
    intrinsics.sort(byId);

    const aliases = surface.barrelExports.flatMap(({ barrel, name, path, imported }) => {
        const trail: Array<Hop> = [];
        program.exportOf(path, imported, trail);
        const id = trail.map(idOf).find(found => found !== undefined);
        if (id !== undefined) return [{ specifier: barrel, export: name, id }];
        problems.push(`${barrel} exports ${name}, which no public module exports`);
        return [];
    });

    const ids = new Set(intrinsics.map(intrinsic => intrinsic.id));
    const moduleNames = new Set(surface.modules.map(module => module.name));
    for (const name of runtimeModules) {
        if (!moduleNames.has(name)) problems.push(`runtime module ${name} is not a public module`);
    }
    for (const { id } of factories) {
        if (!ids.has(id)) problems.push(`allowlisted factory ${id} is not an export`);
    }
    for (const { id, port } of jsOnlyExports) {
        if (!ids.has(id)) problems.push(`${port} names ${id}, which is not an export`);
        else if (tagged.get(id) !== port) {
            problems.push(`${id} lacks \`@corescript-js-only ${port}\` in its JSDoc`);
        }
    }
    for (const [id, port] of tagged) {
        if (jsOnlyById.get(id)?.port !== port) {
            problems.push(
                `${id} is tagged @corescript-js-only ${port}, which CS-0002 does not list`,
            );
        }
    }

    const baseline = loadBaseline();
    for (const [id, reasons] of shortfalls) {
        if (baseline.has(id)) continue;
        problems.push(`${id} is a dual that ${reasons.join("; ")} (CS-0002 Part A item 3)`);
    }
    for (const id of baseline) {
        if (shortfalls.has(id)) continue;
        problems.push(
            `baseline.json records ${id}, which now declares both overloads; delete it, so the baseline only shrinks`,
        );
    }

    const pin = JSON.parse(readFileSync(upstreamPinFile, "utf8")) as UpstreamPin;
    const runtime = new Set(runtimeModules);
    const manifest: Manifest = {
        format: "corescript-intrinsics",
        formatVersion: 1,
        documentation:
            "https://github.com/corescript/core-effect-ts/blob/main/tooling/intrinsics/README.md",
        idScheme:
            "<Module>.<export>: the namespace a barrel of the package exports the module as, then the export name; a member of an exported namespace appends .<member>.",
        package: { name: surface.packageName, version: surface.version },
        upstream: {
            name: "effect",
            version: pin.effect,
            repository: pin.repository,
            commit: pin.commit,
        },
        modules: surface.modules.map(({ name, specifier, barrel }) => ({
            name,
            specifier,
            barrel,
            runtime: runtime.has(name),
        })),
        aliases,
        factories,
        portability: { jsOnly: jsOnlyExports, rules: portabilityRules },
        intrinsics,
    };
    return { manifest, problems, baselined: [...baseline].filter(id => shortfalls.has(id)) };
};
