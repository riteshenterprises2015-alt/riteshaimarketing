/**
 * Shared identifiers for the scheduled-publishing heartbeat / history rows
 * stored in AuditLog. Kept in a tiny module so read-only consumers (admin
 * dashboard, tests) do not need to import the whole publishing service.
 */
export const SCHEDULED_PUBLISH_HEARTBEAT_ID = '0b6f1f2c-8a4e-4b6a-9d0f-2f7c3e9a1b02';
export const SCHEDULED_PUBLISH_HEARTBEAT_ACTION = 'scheduled_publish_heartbeat';
export const SCHEDULED_PUBLISH_RUN_ACTION = 'scheduled_publish_run';

/** Max automatic attempts per platform/version before manual action is needed. */
export const SCHEDULED_PUBLISH_MAX_ATTEMPTS = 3;
