import mqtt, { type MqttClient } from "mqtt";
import { useCallback, useEffect, useRef, useState } from "react";
import { METER_BROKER, METER_TOPICS } from "../config";
import type { ConnStatus } from "./useLoggerFeed";

/** One eltag channel: [active W, reactive VAr, kWh, kVAh, current A]. */
export type EltagRow = [number, number, number, number, number];
export interface EltagPayload {
	eltag: { ph: number; data: EltagRow[] }[];
}

/** raw/<meter> — whole-meter readings; r/y/b-suffixed fields are per phase. */
export interface MeteringPayload {
	m_id: string;
	t: number;
	a: number;
	v: number;
	c: number;
	pf: number;
	f: number;
	e: number;
	[k: string]: unknown;
}

export interface AuxPayload {
	m_id: string;
	t: number;
	[k: string]: unknown;
}

interface Stamped<T> {
	data: T;
	/** Local receive time, ms. */
	at: number;
}

export interface MeterFeed {
	status: ConnStatus;
	error: string | null;
	metering?: Stamped<MeteringPayload>;
	appliance?: Stamped<EltagPayload>;
	aux?: Stamped<AuxPayload>;
	/**
	 * Last command seen on stmUpdateTopic, ours or anyone's. `retained` marks the
	 * broker's stored copy, which can be stale.
	 */
	control?: Stamped<unknown> & { retained: boolean };
	/** Whole-meter active power (W) since the page opened, oldest first. */
	powerHistory: { at: number; w: number }[];
}

const MAX_HISTORY = 900;

type Key = keyof typeof METER_TOPICS;
export type Publish = (topic: string, payload: unknown) => Promise<void>;

/** Office meter 13408 over MQTT, as in meter-live: metering, channels, aux inputs and contactor commands. */
export function useMeterFeed(): MeterFeed & { publish: Publish } {
	const [state, setState] = useState<MeterFeed>({ status: "connecting", error: null, powerHistory: [] });
	const clientRef = useRef<MqttClient | null>(null);

	useEffect(() => {
		const keyByTopic = new Map<string, Key>(Object.entries(METER_TOPICS).map(([k, t]) => [t, k as Key]));
		const client = mqtt.connect(METER_BROKER, {
			clientId: `feriv-site-live-${Math.random().toString(16).slice(2, 10)}`,
			reconnectPeriod: 3000,
			connectTimeout: 10_000,
		});
		clientRef.current = client;

		client.on("connect", () => {
			setState(s => ({ ...s, status: "connected", error: null }));
			client.subscribe([...keyByTopic.keys()], err => {
				if (err) setState(s => ({ ...s, error: `Subscribe failed: ${err.message}` }));
			});
		});
		client.on("reconnect", () => setState(s => ({ ...s, status: "reconnecting" })));
		client.on("offline", () => setState(s => ({ ...s, status: "offline" })));
		client.on("error", err => setState(s => ({ ...s, error: err.message })));

		client.on("message", (topic, buf, packet) => {
			const key = keyByTopic.get(topic);
			if (!key) return;
			let data: unknown;
			try {
				data = JSON.parse(buf.toString());
			} catch {
				return;
			}
			const at = Date.now();
			setState(s => {
				switch (key) {
					case "metering": {
						const m = data as MeteringPayload;
						const powerHistory =
							typeof m.a === "number" ? [...s.powerHistory, { at, w: m.a }].slice(-MAX_HISTORY) : s.powerHistory;
						return { ...s, metering: { data: m, at }, powerHistory };
					}
					case "appliance":
						return { ...s, appliance: { data: data as EltagPayload, at } };
					case "aux":
						return { ...s, aux: { data: data as AuxPayload, at } };
					case "control":
						return { ...s, control: { data, at, retained: packet.retain } };
				}
			});
		});

		return () => {
			clientRef.current = null;
			client.end(true);
		};
	}, []);

	/** QoS 1 publish; rejects if not connected or the broker refuses it. */
	const publish = useCallback<Publish>(
		(topic, payload) =>
			new Promise((resolve, reject) => {
				const c = clientRef.current;
				if (!c?.connected) return reject(new Error("Not connected to the meter broker"));
				c.publish(topic, JSON.stringify(payload), { qos: 1 }, err => (err ? reject(err) : resolve()));
			}),
		[],
	);

	return { ...state, publish };
}

/** Re-renders every `ms` so "N s ago" labels stay current. */
export function useNow(ms = 1000) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), ms);
		return () => clearInterval(id);
	}, [ms]);
	return now;
}
