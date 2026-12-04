import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Measurement } from "./measure.ts";
import type { TargetName } from "./targets.ts";

import { benchmarksDirectory } from "./paths.ts";

interface FixtureBudget {
    /** The most gzip-9 bytes the fixture's bundle may weigh (1 kB = 1000 bytes). */
    readonly gzipBytes: number;
    /** Original files (`file`) or declarations (`file#Name`) that must contribute no byte. */
    readonly zeroBytes: ReadonlyArray<string>;
}

interface Budgets {
    /** The target the budgets hold for. */
    readonly target: TargetName;
    /** The target whose Brotli size each fixture may not exceed. */
    readonly brotliBaseline: TargetName;
    readonly fixtures: Readonly<Record<string, FixtureBudget>>;
}

const isTargetName = (value: unknown): value is TargetName =>
    value === "effect" || value === "projection";

const isFixtureBudget = (value: unknown): value is FixtureBudget =>
    typeof value === "object" &&
    value !== null &&
    "gzipBytes" in value &&
    typeof value.gzipBytes === "number" &&
    "zeroBytes" in value &&
    Array.isArray(value.zeroBytes) &&
    value.zeroBytes.every(entry => typeof entry === "string");

const isBudgets = (value: unknown): value is Budgets =>
    typeof value === "object" &&
    value !== null &&
    "target" in value &&
    isTargetName(value.target) &&
    "brotliBaseline" in value &&
    isTargetName(value.brotliBaseline) &&
    "fixtures" in value &&
    typeof value.fixtures === "object" &&
    value.fixtures !== null &&
    Object.values(value.fixtures).every(isFixtureBudget);

export const loadBudgets = (): Budgets => {
    const file = join(benchmarksDirectory, "budgets.json");
    const budgets: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!isBudgets(budgets)) {
        throw new Error(
            `${file}: expected { target, brotliBaseline, fixtures: { gzipBytes, zeroBytes } }`,
        );
    }
    return budgets;
};

const bytes = (count: number): string => `${count.toLocaleString("en-US")} B`;

const fixtureViolations = (
    name: string,
    budget: FixtureBudget,
    measured: Measurement,
    baseline: Measurement | undefined,
    budgets: Budgets,
): Array<string> => {
    const violations: Array<string> = [];
    if (measured.bytes.gzip > budget.gzipBytes) {
        violations.push(
            `${name}: gzip ${bytes(measured.bytes.gzip)} exceeds its budget of ${bytes(budget.gzipBytes)}`,
        );
    }
    for (const entry of budget.zeroBytes) {
        const { declarations, modules } = measured.attribution;
        const attributed = (entry.includes("#") ? declarations : modules)[entry] ?? 0;
        if (attributed > 0)
            violations.push(`${name}: ${entry} contributes ${bytes(attributed)}, not 0`);
    }
    if (baseline === undefined) {
        violations.push(`${name}: no ${budgets.brotliBaseline} measurement to compare Brotli with`);
    } else if (measured.bytes.brotli > baseline.bytes.brotli) {
        violations.push(
            `${name}: Brotli ${bytes(measured.bytes.brotli)} exceeds ${budgets.brotliBaseline}'s ${bytes(baseline.bytes.brotli)}`,
        );
    }
    return violations;
};

/** Every budget or invariant the measurements break, including fixtures without a budget. */
export const budgetViolations = (
    budgets: Budgets,
    measurements: ReadonlyArray<Measurement>,
): Array<string> => {
    const of = (target: TargetName, fixture: string) =>
        measurements.find(m => m.target === target && m.fixture === fixture);
    const measuredFixtures = new Set(measurements.map(m => m.fixture));
    const unbudgeted = [...measuredFixtures]
        .filter(fixture => !Object.hasOwn(budgets.fixtures, fixture))
        .map(fixture => `${fixture}: has no budget in budgets.json`);
    const budgeted = Object.entries(budgets.fixtures).flatMap(([fixture, budget]) => {
        const measured = of(budgets.target, fixture);
        if (measured === undefined)
            return [`${fixture}: has a budget but no ${budgets.target} measurement`];
        return fixtureViolations(
            fixture,
            budget,
            measured,
            of(budgets.brotliBaseline, fixture),
            budgets,
        );
    });
    return [...unbudgeted, ...budgeted];
};
