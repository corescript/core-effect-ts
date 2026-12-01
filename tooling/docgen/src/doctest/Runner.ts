/**
 * The Vitest runner the doctest plugin configures: a source file with marked examples is collected
 * through its generated collector module instead of being executed. Ported from `@effect/doctest`
 * 4.1.7 (`packages/tools/doctest/src/Runner.ts`, MIT; see THIRD_PARTY_NOTICES.md).
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { TestRunner } from "vitest";

import * as Protocol from "./Protocol.ts";

export const wrap = (Base: typeof TestRunner): typeof TestRunner =>
    class DoctestRunner extends Base {
        override importFile(filepath: string, source: "collect" | "setup"): unknown {
            if (source !== "collect") {
                return super.importFile(filepath, source);
            }

            return readFile(filepath).then(contents => {
                if (!contents.includes("import.meta.vitest")) {
                    return super.importFile(filepath, source);
                }

                const version = createHash("sha256").update(contents).digest("hex").slice(0, 16);
                return super.importFile(Protocol.collectorId(filepath, version), source);
            });
        }
    };

export default wrap(TestRunner);
