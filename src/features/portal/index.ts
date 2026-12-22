// Client-safe exports only. Server code imports from
// "~/features/portal/server/portal-service" directly so it never ends up in a
// client bundle through this barrel.
// biome-ignore lint/performance/noBarrelFile: the feature's public API; deep imports are the exception, see README "Adding a new feature".
export { CloseOnEscape } from "./components/close-on-escape";
export { TicketForm } from "./components/ticket-form";
