/**
 * The desktop bridge is the domain layer's only external transport. Keeping
 * it behind this module means no domain model or feature code imports the
 * bridge directly, so the wire format can change in one place.
 */
export { Channel, invoke } from "@sandy/external";
