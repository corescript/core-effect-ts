import type { Book } from "./domain.ts";
import type { SearchState } from "./search.ts";

const describe = (state: SearchState): string => {
    switch (state._tag) {
        case "Idle":
            return "Search the catalog by title or author.";
        case "Invalid":
        case "Failed":
            return state.message;
        case "Searching":
            return `Searching for “${state.query}”…`;
        case "Found":
            return state.books.length === 0
                ? `No books match “${state.query}”.`
                : `${state.books.length} found for “${state.query}”.`;
    }
};

const item = (book: Book): HTMLLIElement => {
    const element = document.createElement("li");
    element.textContent = `${book.title} — ${book.author}, ${book.year}`;
    return element;
};

/** Shows `state`. While a search runs, the previous results stay up. */
export const render = (status: HTMLElement, results: HTMLElement, state: SearchState): void => {
    status.textContent = describe(state);
    results.ariaBusy = String(state._tag === "Searching");
    if (state._tag === "Searching") return;
    results.replaceChildren(...(state._tag === "Found" ? state.books.map(item) : []));
};
