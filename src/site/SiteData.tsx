import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ASSETS, KETTLE, isDoorOpen } from "../config";
import { alertTitle, isActive, occurrenceId, type Alert } from "../live/alerts";
import { activeSource, buildChannels, type Channel, type SourceId } from "../live/channels";
import { useContactors } from "../live/useContactors";
import { useTodayKwh } from "../live/useTodayKwh";
import { latest, useLoggerFeed, type LoggerFeed, type Point } from "../mqtt/useLoggerFeed";
import { useMeterFeed, useNow, type MeterFeed, type Publish } from "../mqtt/useMeterFeed";

/** The logger counts as not reporting after this long without a message. */
export const LOGGER_STALE_MS = 5 * 60_000;
/** Meter channels count as stale after this long. */
export const METER_STALE_MS = 30_000;

export type EventKind = "door" | "source" | "logger" | "meter" | "command" | "alert";
export interface SiteEvent {
	id: number;
	at: number;
	kind: EventKind;
	tone: "ok" | "warn" | "bad" | "info";
	title: string;
	sub: string;
}

interface SiteData {
	now: number;
	logger: LoggerFeed;
	loggerLive: boolean;
	meter: MeterFeed & { publish: Publish };
	meterLive: boolean;
	channels: Channel[];
	/** AR / SC / EL alerts still arriving, newest occurrence first. */
	alerts: Alert[];
	/** The kettle itself is in alarm (arcing). */
	kettleAlarm: boolean;
	/** Whole-meter active power, W. Excludes the kettle, which has its own meter. */
	totalW?: number;
	source: SourceId;
	contactors: ReturnType<typeof useContactors>;
	reading: (signalId: string) => Point | undefined;
	doorOpen: boolean | null;
	today: ReturnType<typeof useTodayKwh>;
	/** What changed while the page was open, newest first. */
	events: SiteEvent[];
}

const Ctx = createContext<SiteData | null>(null);

export function useSite() {
	const v = useContext(Ctx);
	if (!v) throw new Error("useSite must be used within SiteDataProvider");
	return v;
}

export const DOOR_SIGNAL = ASSETS.find(a => a.signal.kind === "door")!.signal.signalId;

let eventSeq = 0;

export function SiteDataProvider({ user, children }: { user: string; children: ReactNode }) {
	const now = useNow(1000);
	const logger = useLoggerFeed();
	const meter = useMeterFeed();
	const contactors = useContactors(meter, user);

	const eltag = meter.appliance?.data;
	const metering = meter.metering?.data;
	const kettle = meter.kettle && now - meter.kettle.at < METER_STALE_MS ? meter.kettle.data : undefined;
	const channels = useMemo(() => buildChannels(eltag, metering, kettle), [eltag, metering, kettle]);
	const alerts = meter.alerts.filter(a => isActive(a, now)).sort((a, b) => b.since - a.since);
	const kettleAlarm = alerts.some(a => KETTLE.alarmCodes.includes(a.code));
	const source = activeSource(meter.aux?.data);
	const totalW = metering?.a ?? (eltag ? channels.reduce((a, c) => a + (c.source ? 0 : (c.w ?? 0)), 0) : undefined);
	const today = useTodayKwh(metering);

	const loggerLive = logger.lastAt != null && now - logger.lastAt < LOGGER_STALE_MS;
	const meterLive = meter.appliance != null && now - meter.appliance.at < METER_STALE_MS;
	const door = latest(logger, DOOR_SIGNAL);
	const doorOpen = door?.v == null ? null : isDoorOpen(door.v);

	// ── Activity feed: record changes, not every reading ──
	const [events, setEvents] = useState<SiteEvent[]>([]);
	const push = (e: Omit<SiteEvent, "id">) => setEvents(l => [{ ...e, id: ++eventSeq }, ...l].slice(0, 60));
	const prev = useRef<{ door?: boolean | null; source?: SourceId; logger?: boolean; meter?: boolean; cmds: number }>({ cmds: 0 });

	useEffect(() => {
		const p = prev.current;
		if (doorOpen != null && p.door !== undefined && p.door !== null && p.door !== doorOpen)
			push({
				at: door?.t ?? Date.now(),
				kind: "door",
				tone: doorOpen ? "warn" : "ok",
				title: doorOpen ? "Main DB door opened" : "Main DB door closed",
				sub: "Door sensor",
			});
		if (doorOpen != null) p.door = doorOpen;
	}, [doorOpen, door?.t]);

	useEffect(() => {
		const p = prev.current;
		if (!meter.aux) return;
		if (p.source && p.source !== source)
			push({
				at: Date.now(),
				kind: "source",
				tone: source === "battery" ? "warn" : "ok",
				title: source === "battery" ? "Site moved to battery" : "Site back on grid",
				sub: "Power source changed",
			});
		p.source = source;
	}, [source, meter.aux]);

	useEffect(() => {
		const p = prev.current;
		if (logger.lastAt == null) return;
		if (p.logger === undefined) {
			p.logger = loggerLive;
			push({ at: Date.now(), kind: "logger", tone: "ok", title: "Site sensors connected", sub: "Door, temperature, level and pressure" });
		} else if (p.logger !== loggerLive) {
			p.logger = loggerLive;
			push({
				at: Date.now(),
				kind: "logger",
				tone: loggerLive ? "ok" : "bad",
				title: loggerLive ? "Site sensors are reporting again" : "Site sensors stopped reporting",
				sub: "Door, temperature, level and pressure",
			});
		}
	}, [loggerLive, logger.lastAt]);

	useEffect(() => {
		const p = prev.current;
		if (!meter.appliance) return;
		if (p.meter === undefined) {
			p.meter = meterLive;
			push({ at: Date.now(), kind: "meter", tone: "ok", title: "Energy meter connected", sub: "Power and appliances" });
		} else if (p.meter !== meterLive) {
			p.meter = meterLive;
			push({
				at: Date.now(),
				kind: "meter",
				tone: meterLive ? "ok" : "bad",
				title: meterLive ? "Energy meter is reporting again" : "Energy meter stopped reporting",
				sub: "Power and appliances",
			});
		}
	}, [meterLive, meter.appliance]);

	useEffect(() => {
		const p = prev.current;
		const fresh = contactors.log.length - p.cmds;
		if (fresh > 0)
			contactors.log.slice(0, fresh).forEach(l =>
				push({
					at: l.at,
					kind: "command",
					tone: l.result === "sent" ? "info" : "bad",
					title: `${l.load} ${l.value ? "on" : "off"} · ${l.result === "sent" ? "command sent" : "send failed"}`,
					sub: `By ${l.by}`,
				}),
			);
		p.cmds = contactors.log.length;
	}, [contactors.log]);

	const seenAlerts = useRef(new Set<string>());
	useEffect(() => {
		for (const a of meter.alerts) {
			const id = occurrenceId(a);
			if (seenAlerts.current.has(id)) continue;
			seenAlerts.current.add(id);
			push({ at: a.since, kind: "alert", tone: "bad", title: alertTitle(a), sub: `Meter ${KETTLE.meterId}${a.value ? ` · ${a.value}` : ""}` });
		}
	}, [meter.alerts]);

	const value: SiteData = {
		now,
		logger,
		loggerLive,
		meter,
		meterLive,
		channels,
		alerts,
		kettleAlarm,
		totalW,
		source,
		contactors,
		reading: id => latest(logger, id),
		doorOpen,
		today,
		events,
	};
	return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
