/**
 * UI-level "Coming Soon" flags.
 *
 * These only change what the web UI shows. Turning a flag to false restores the
 * normal UI without touching saved credentials, API routes, existing social
 * accounts, or the manual WhatsApp approval workflow.
 */
export const COMING_SOON = {
  aiGenerator: true,
  whatsappAutoConnection: true,
  linkedinConnection: true,
} as const;

export type ComingSoonFeature = keyof typeof COMING_SOON;
