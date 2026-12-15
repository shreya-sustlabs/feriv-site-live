import mqtt from "mqtt";
import { useEffect, useState } from "react";
import { ASSETS, LOGGER_BROKER, SITE } from "../config";

export type ConnStatus = "connecting" | "connected" | "reconnecting" | "offline";

export interface Point {
	/** Reading time, ms (the logger's timestamp, or receive time if it has none). */
	t: number;
	v: number | null;
}

export interface LoggerFeed {
	status: ConnStatus;
	error: string | null;
	/** Receive time of the last message, ms. */
	lastAt?: number;
	/** Logger timestamp of the last message, ms. */
	lastTs?: number;
	lastPayload?: Record<string, unknown>;
	/** Per signal id: every reading since the page opened, oldest first. */
	series: Record<string, Point[]>;
	messages: number;
}

const MAX_POINTS = 720;
const IDS = ASSETS.map(a => a.signal.signalId);

/** An ISO time without a zone is UTC, as the backend ingestor reads it. */
function parseTs(raw: unknown): number | undefined {
	if (typeof raw !== "string" || !raw.trim()) return undefined;
	const s = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw.trim()) ? raw.trim() : `${raw.trim()}Z`;
	const t = Date.parse(s);
	return Number.isFinite(t) ? t : undefined;
}

/**
 * A signal's value, read the way the backend ingestor reads it: a `!` value is
 * derived by the logger and ignored, `_O` is a counter's absolute reading,
 * null / "NaN" is a reading with no value. Returns undefined when the message
 * doesn't carry the signal at all.
 */
function readSignal(payload: Record<string, unknown>, id: string): number | null | undefined {
	const raw = id + "_O" in payload ? payload[id + "_O"] : payload[id];
	if (raw === undefined) return undefined;
	if (raw === null) return null;
	if (typeof raw === "boolean") return raw ? 1 : 0;
	if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
	if (typeof raw === "string") {
		const s = raw.trim();
		if (s.startsWith("!")) return undefined;
		if (!s || s.toLowerCase() === "nan") return null;
		const n = Number(s);
		return Number.isFinite(n) ? n : null;
	}
	return undefined;
}

/** Subscribes to logger/signals/<logger-id> and keeps every reading of the four signals. */
export function useLoggerFeed(): LoggerFeed {
	const [state, setState] = useState<LoggerFeed>({ status: "connecting", error: null, series: {}, messages: 0 });

	useEffect(() => {
		const client = mqtt.connect(LOGGER_BROKER, {
			clientId: `feriv-site-live-${Math.random().toString(16).slice(2, 10)}`,
			reconnectPeriod: 3000,
			connectTimeout: 10_000,
		});

		client.on("connect", () => {
			setState(s => ({ ...s, status: "connected", error: null }));
			client.subscribe(SITE.loggerTopic, err => {
				if (err) setState(s => ({ ...s, error: `Subscribe failed: ${err.message}` }));
			});
		});
		client.on("reconnect", () => setState(s => ({ ...s, status: "reconnecting" })));
		client.on("offline", () => setState(s => ({ ...s, status: "offline" })));
		client.on("error", err => setState(s => ({ ...s, error: err.message })));

		client.on("message", (topic, buf) => {
			if (topic !== SITE.loggerTopic) return;
			let payload: Record<string, unknown>;
			try {
				payload = JSON.parse(buf.toString());
			} catch {
				return;
			}
			if (!payload || typeof payload !== "object") return;
			const at = Date.now();
			const ts = parseTs(payload.timestamp) ?? at;

			setState(s => {
				const series = { ...s.series };
				for (const id of IDS) {
					const v = readSignal(payload, id);
					if (v === undefined) continue;
					series[id] = [...(series[id] ?? []), { t: ts, v }].slice(-MAX_POINTS);
				}
				return { ...s, series, lastAt: at, lastTs: ts, lastPayload: payload, messages: s.messages + 1 };
			});
		});

		return () => {
			client.end(true);
		};
	}, []);

	return state;
}

/** Latest reading of a signal, if any has arrived. */
export const latest = (feed: LoggerFeed, id: string): Point | undefined => feed.series[id]?.at(-1);
