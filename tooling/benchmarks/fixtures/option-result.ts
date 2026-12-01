// expect: 42 0 ok:Ada error:empty name
import { Option, Result } from "effect";

const parseInteger = (input: string): Option.Option<number> => {
    const value = Number.parseInt(input, 10);
    return Number.isNaN(value) ? Option.none() : Option.some(value);
};

const doubled = (input: string): number =>
    parseInteger(input).pipe(
        Option.map(value => value * 2),
        Option.getOrElse(() => 0),
    );

const nonEmpty = (name: string): Result.Result<string, string> =>
    name.length > 0 ? Result.succeed(name) : Result.fail("empty name");

const describe = (name: string): string =>
    nonEmpty(name).pipe(
        Result.match({
            onSuccess: value => `ok:${value}`,
            onFailure: error => `error:${error}`,
        }),
    );

console.log(doubled("21"), doubled("twenty-one"), describe("Ada"), describe(""));
