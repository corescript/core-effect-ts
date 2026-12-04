import { listen } from "./server.ts";

const server = await listen(Number(process.env.PORT ?? 3000));
console.log(`Serving the todo API on ${server.url}/todos (Ctrl-C stops it)`);

const shutdown = async () => {
    await server.shutdown();
    console.log("Stopped: every connection closed and every service released.");
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
