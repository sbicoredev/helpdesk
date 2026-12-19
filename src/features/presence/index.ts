// Client-safe exports only. Server code imports from
// "~/features/presence/server/presence-service" directly so it never ends up in
// a client bundle through this barrel.
// biome-ignore lint/performance/noBarrelFile: the feature's public API; deep imports are the exception, see README "Adding a new feature".
export {
  TicketPresence,
  useReportReplying,
} from "./components/ticket-presence";
