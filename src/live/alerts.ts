/**
 * User alerts from test/event/<meter>. The meter sends
 *   { "m_id": "9752", "event": "AR", "phase": "r" | "y" | "b" | "NA", "t": <unix s>, "value"?: number | null }
 * and repeats it every ~2 s while the condition lasts, so repeats are folded into one
 * alert per code + phase, active while it keeps arriving (same rules as meter-live).
 */

export type AlertCode = "AR" | "SC" | "EL";

/** The only events shown to users. Any other code on the topic is ignored. */
const ALERT_INFO: Record<AlertCode, { name: string; fmt?: (v: number) => string }> = {
	AR: { name: "Arcing" },
	SC: { name: "Short circuit" },
	EL: { name: "Earth leakage", fmt: v => `${(v * 1000).toFixed(0)} mA` },
};

/** An alert stays active this long after its last repeat. */
export const ALERT_ACTIVE_MS = 60_000;

export interface Alert {
	/** Code + phase. */
	key: string;
	code: AlertCode;
	name: string;
	/** "R", "Y", "B", or null when the event is not per phase. */
	phase: string | null;
	/** Formatted latest value, if the event carries one. */
	value: string | null;
	/** Start of this occurrence: the first event after a quiet gap. */
	since: number;
	last: number;
}

/** Fold one event into the list. Returns the same list when it isn't a user alert. */
export function addAlert(alerts: Alert[], data: unknown, at: number): Alert[] {
	const p = data as { event?: unknown; phase?: unknown; value?: unknown } | null;
	const code = typeof p?.event === "string" ? p.event.trim().toUpperCase() : "";
	if (!Object.hasOwn(ALERT_INFO, code)) return alerts;
	const info = ALERT_INFO[code as AlertCode];
	const phase = typeof p?.phase === "string" && /^[ryb]$/i.test(p.phase) ? p.phase.toUpperCase() : null;
	const key = `${code}|${phase ?? "-"}`;
	const old = alerts.find(a => a.key === key);
	const ongoing = old && at - old.last < ALERT_ACTIVE_MS ? old : undefined;
	const value = typeof p?.value === "number" ? (info.fmt ? info.fmt(p.value) : String(p.value)) : (ongoing?.value ?? null);
	const next: Alert = { key, code: code as AlertCode, name: info.name, phase, value, since: ongoing?.since ?? at, last: at };
	return old ? alerts.map(a => (a === old ? next : a)) : [...alerts, next];
}

export const isActive = (a: Alert, now: number) => now - a.last < ALERT_ACTIVE_MS;

/** One occurrence of an alert, so dismissing it doesn't hide a later one. */
export const occurrenceId = (a: Alert) => `${a.key}@${a.since}`;

/** "Arcing · R phase" */
export const alertTitle = (a: Alert) => (a.phase ? `${a.name} · ${a.phase} phase` : a.name);
