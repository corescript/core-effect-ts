/**
 * Runs each LLMS.md topic that is a program: importing it runs it, and its `// =>` comments are
 * assertions. The topics that teach @corescript/vitest are test files Vitest runs directly.
 */
import { relative } from "node:path";
import { test } from "vitest";

import { aiDocsDirectory, isTestTopic, topicFiles } from "./src/targets.ts";

for (const file of topicFiles().filter(file => !isTestTopic(file))) {
    test(relative(aiDocsDirectory, file), () => import(file));
}
