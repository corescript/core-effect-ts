export interface Problem {
    readonly file: string;
    readonly line: number | undefined;
    readonly message: string;
}
