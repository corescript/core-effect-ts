/** The percentile of the values, interpolating linearly between the two nearest ranks. */
export const percentile = (values: ReadonlyArray<number>, fraction: number): number => {
    const sorted = values.toSorted((a, b) => a - b);
    const rank = (sorted.length - 1) * fraction;
    const lower = sorted[Math.floor(rank)] ?? Number.NaN;
    const upper = sorted[Math.ceil(rank)] ?? Number.NaN;
    return lower + (upper - lower) * (rank - Math.floor(rank));
};

/** The sample standard deviation over the mean. */
export const relativeStandardDeviation = (values: ReadonlyArray<number>): number => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance =
        values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
    return Math.sqrt(variance) / mean;
};
