/**
 * Lightweight structured client logging.
 *
 * Emits one JSON object per event so cache hits, exports, and errors can be
 * traced in the browser console (and in whatever client telemetry a deploy
 * pipes console output into). Never logs file contents or auth tokens.
 */

export type LogLevel = "info" | "warn" | "error";

export type LogFields = Record<string, string | number | boolean | null | undefined>;

export function logEvent(level: LogLevel, event: string, fields?: LogFields): void {
  const entry = { ts: new Date().toISOString(), level, event, ...fields };
  const line = JSON.stringify(entry);
  switch (level) {
    case "error":
      console.error(line);
      break;
    case "warn":
      console.warn(line);
      break;
    default:
      console.info(line);
  }
}
