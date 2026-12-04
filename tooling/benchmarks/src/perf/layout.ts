/**
 * Where a bundle's code and objects land in memory moves a nanosecond-scale case by up to 10% even
 * when the code it runs is identical: on `gen/sync`, prepending never-called functions to the same
 * bundle moved it between 20.6 and 22.5 ns per operation. One build of each target is one sample of
 * that layout effect, so a comparison of two builds measures their layouts as much as their code.
 * Each repeat therefore runs both targets behind the same block of never-called functions, a
 * different size per repeat, and the gates compare the mean over those layouts (the remedy of
 * Curtsinger and Berger's Stabilizer, 2013, applied per process).
 */

/** The number of never-called functions in front of repeat `repeat`'s bundles: 0 to 508. */
const functionCount = (repeat: number): number => (repeat * 211) % 509;

/** The source that goes in front of a bundle in repeat `repeat`, the same for every target. */
export const layoutPrefix = (repeat: number): string =>
    Array.from(
        { length: functionCount(repeat) },
        (_, index) =>
            `function __layout${index}(a){let x=a|0;for(let j=0;j<${2 + (index % 7)};j++)x=(x*${3 + ((index * 37) % 94)}+${index})|0;return x}\n`,
    ).join("");
