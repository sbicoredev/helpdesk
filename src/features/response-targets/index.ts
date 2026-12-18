// Client-safe exports only. Server code imports from
// "~/features/response-targets/server/response-targets-service" directly so it
// never ends up in a client bundle through this barrel.
// biome-ignore lint/performance/noBarrelFile: the feature's public API; deep imports are the exception, see README "Adding a new feature".
export { ResponseTargetsForm } from "./components/response-targets-form";
export type { ResponseTarget } from "./types";
