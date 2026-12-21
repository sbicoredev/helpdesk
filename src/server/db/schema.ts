// biome-ignore lint/performance/noBarrelFile: drizzle-kit and the db client need one module that aggregates every feature's tables.
export * from "~/features/attachments/server/db-schema";
export * from "~/features/auth/server/db-schema";
export * from "~/features/email/server/db-schema";
export * from "~/features/notification/server/db-schema";
export * from "~/features/presence/server/db-schema";
export * from "~/features/response-targets/server/db-schema";
export * from "~/features/tickets/server/db-schema";
export * from "~/features/workspaces/server/db-schema";
