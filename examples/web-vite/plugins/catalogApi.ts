import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const books = [
    { id: "dune", title: "Dune", author: "Frank Herbert", year: 1965 },
    { id: "dune-messiah", title: "Dune Messiah", author: "Frank Herbert", year: 1969 },
    {
        id: "left-hand",
        title: "The Left Hand of Darkness",
        author: "Ursula K. Le Guin",
        year: 1969,
    },
    { id: "dispossessed", title: "The Dispossessed", author: "Ursula K. Le Guin", year: 1974 },
    { id: "earthsea", title: "A Wizard of Earthsea", author: "Ursula K. Le Guin", year: 1968 },
    { id: "foundation", title: "Foundation", author: "Isaac Asimov", year: 1951 },
    { id: "neuromancer", title: "Neuromancer", author: "William Gibson", year: 1984 },
    { id: "kindred", title: "Kindred", author: "Octavia E. Butler", year: 1979 },
    { id: "parable", title: "Parable of the Sower", author: "Octavia E. Butler", year: 1993 },
    { id: "hyperion", title: "Hyperion", author: "Dan Simmons", year: 1989 },
    { id: "solaris", title: "Solaris", author: "Stanisław Lem", year: 1961 },
    { id: "ancillary", title: "Ancillary Justice", author: "Ann Leckie", year: 2013 },
];

/** How long the stub takes to answer: long enough that a search can be cancelled while in flight. */
const latency = 500;

const search = (request: IncomingMessage, response: ServerResponse): void => {
    const query = new URL(request.url ?? "/", "http://localhost").searchParams.get("q") ?? "";
    const needle = query.toLowerCase();
    const matches = books.filter(book =>
        `${book.title} ${book.author}`.toLowerCase().includes(needle),
    );
    setTimeout(() => {
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify({ query, books: matches }));
    }, latency);
};

/**
 * Stands in for the catalog's HTTP API, `GET /api/books?q=<query>`, on Vite's dev and preview
 * servers.
 */
export const catalogApi = (): Plugin => ({
    name: "catalog-api",
    configureServer(server) {
        server.middlewares.use("/api/books", search);
    },
    configurePreviewServer(server) {
        server.middlewares.use("/api/books", search);
    },
});
