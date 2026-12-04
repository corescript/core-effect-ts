/**
 * Why a committed manifest differs from the one the source produces: entries the committed one
 * lacks (an export without an entry), entries for exports that no longer exist, changed entries,
 * and changed header fields.
 */
import type { Intrinsic, Manifest } from "./manifest.ts";

const limit = 20;

const listed = (heading: string, ids: ReadonlyArray<string>): Array<string> => {
    if (ids.length === 0) return [];
    const shown = ids.slice(0, limit).join(", ");
    const more = ids.length > limit ? ` and ${ids.length - limit} more` : "";
    return [`${heading} (${ids.length}): ${shown}${more}`];
};

export const staleness = (committedText: string, current: Manifest): Array<string> => {
    let committed: Manifest;
    try {
        committed = JSON.parse(committedText) as Manifest;
    } catch {
        return ["it is not valid JSON"];
    }
    const committedById = new Map<string, Intrinsic>(
        (committed.intrinsics ?? []).map(entry => [entry.id, entry]),
    );
    const currentIds = new Set(current.intrinsics.map(entry => entry.id));
    const missing = current.intrinsics
        .filter(entry => !committedById.has(entry.id))
        .map(entry => entry.id);
    const removed = [...committedById.keys()].filter(id => !currentIds.has(id));
    const changed = current.intrinsics
        .filter(entry => {
            const before = committedById.get(entry.id);
            return before !== undefined && JSON.stringify(before) !== JSON.stringify(entry);
        })
        .map(entry => entry.id);
    const { intrinsics: _current, ...currentHeader } = current;
    const { intrinsics: _committed, ...committedHeader } = committed;
    const header = Object.keys({ ...currentHeader, ...committedHeader }).filter(
        key =>
            JSON.stringify(currentHeader[key as keyof typeof currentHeader]) !==
            JSON.stringify(committedHeader[key as keyof typeof committedHeader]),
    );
    const reasons = [
        ...listed("exports without an entry", missing),
        ...listed("entries for exports that no longer exist", removed),
        ...listed("changed entries", changed),
        ...listed("changed fields", header),
    ];
    return reasons.length > 0 ? reasons : ["its formatting differs"];
};
