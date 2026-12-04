// Upstream's own Vitest setup: Effect values compare with `Equal.equals` in `expect(...).toEqual`.
import { addEqualityTesters } from "@effect/vitest";

addEqualityTesters();
