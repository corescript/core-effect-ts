// The Worker's bindings, as `wrangler types` would declare them from a Wrangler configuration.
declare namespace Cloudflare {
    interface Env {
        readonly GUESTBOOK: KVNamespace;
    }
}
interface Env extends Cloudflare.Env {}
