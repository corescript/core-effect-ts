import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { selectWorkerdTests, workerdExclusionsPath } from "./workerd.ts";

// The test files are the same in both checkouts; upstream's is the one `oracle:fetch` provides.
const checkout = fileURLToPath(new URL("./upstream/", import.meta.url));
const { exclusions } = selectWorkerdTests(checkout);
writeFileSync(workerdExclusionsPath, `${JSON.stringify(exclusions, null, 4)}\n`);

const excluded = Object.keys(exclusions.excludedFiles).length;
const removed = Object.values(exclusions.removedTests).flatMap(tests => Object.keys(tests)).length;
console.log(
    `Wrote ${workerdExclusionsPath}: ${excluded} files excluded, ${removed} tests removed.`,
);
