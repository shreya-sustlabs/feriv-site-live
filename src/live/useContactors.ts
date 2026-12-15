import { useCallback, useEffect, useRef, useState } from "react";
import { METER_TOPICS, PHASES } from "../config";
import type { MeterFeed, Publish } from "../mqtt/useMeterFeed";
import { CONTACTOR_COUNT, contactorPayload, decodeContactors, readContactorMessage } from "./contactors";

/** A channel drawing more than this must have its contactor closed. */
const DRAWING_W = 5;
/** After a command, ignore power readings for that contactor this long (the meter lags). */
const SETTLE_MS = 20_000;

export interface CommandLog {
	at: number;
	contactor: number;
	load: string;
	value: boolean;
	payload: number[];
	result: "sent" | "failed";
	error?: string;
	by: string;
}

/**
 * The state of all 40 contactors and a way to switch one (same rules as meter-live).
 * Starts from the state saved in this browser, or all ON so an unknown contactor is
 * never cut by accident. Then follows live commands on the control topic (not the
 * broker's retained copy, which can be stale) and marks any channel drawing power as ON.
 */
export function useContactors(feed: MeterFeed & { publish: Publish }, by: string) {
	const storageKey = "feriv-site-live.contactors";
	const [on, setOnState] = useState<boolean[]>(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
			if (Array.isArray(saved) && saved.length === CONTACTOR_COUNT) return saved.map(Boolean);
		} catch {
			/* fall through */
		}
		return Array(CONTACTOR_COUNT).fill(true);
	});
	const onRef = useRef(on);
	const setOn = useCallback((next: boolean[]) => {
		onRef.current = next;
		setOnState(next);
		localStorage.setItem(storageKey, JSON.stringify(next));
	}, []);

	const [pending, setPending] = useState<Record<number, boolean>>({});
	const [log, setLog] = useState<CommandLog[]>([]);
	const commandedAt = useRef(new Map<number, number>());

	useEffect(() => {
		if (!feed.control || feed.control.retained) return;
		const bytes = readContactorMessage(feed.control.data);
		if (bytes) setOn(decodeContactors(bytes));
	}, [feed.control, setOn]);

	useEffect(() => {
		const eltag = feed.appliance?.data?.eltag;
		if (!eltag) return;
		const now = Date.now();
		let next: boolean[] | null = null;
		for (const p of PHASES) {
			const rows = eltag.find(x => x.ph === p.ph)?.data;
			p.contactors.forEach((n, i) => {
				if (n === null) return;
				const w = rows?.[i]?.[0] ?? 0;
				const recent = now - (commandedAt.current.get(n) ?? 0) < SETTLE_MS;
				if (w > DRAWING_W && !onRef.current[n - 1] && !recent) {
					next ??= [...onRef.current];
					next[n - 1] = true;
				}
			});
		}
		if (next) setOn(next);
	}, [feed.appliance, setOn]);

	const { publish } = feed;
	const setContactor = useCallback(
		async (n: number, value: boolean, load: string) => {
			const next = [...onRef.current];
			next[n - 1] = value;
			const payload = contactorPayload(next);
			commandedAt.current.set(n, Date.now());
			setPending(p => ({ ...p, [n]: value }));
			try {
				await publish(METER_TOPICS.control, payload);
				setOn(next);
				setLog(l => [{ at: Date.now(), contactor: n, load, value, payload: payload.ContactorControl.Contactor, result: "sent" as const, by }, ...l].slice(0, 30));
			} catch (e) {
				const error = e instanceof Error ? e.message : String(e);
				setLog(l => [{ at: Date.now(), contactor: n, load, value, payload: payload.ContactorControl.Contactor, result: "failed" as const, error, by }, ...l].slice(0, 30));
				throw e;
			} finally {
				setPending(p => {
					const rest = { ...p };
					delete rest[n];
					return rest;
				});
			}
		},
		[publish, setOn, by],
	);

	return { on, pending, log, setContactor };
}
