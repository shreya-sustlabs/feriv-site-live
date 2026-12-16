import { useState } from "react";
import { KETTLE, PHASES } from "../config";
import { ago, fixed, istHm, kw, power } from "../format";
import { I } from "../ui/kit";
import { Sparkline, useTween } from "../ui/viz";
import { DOOR_SIGNAL, useSite, type EventKind, type SiteEvent } from "./SiteData";

export type Tab = "overview" | "deepdive" | "controls";

/** Four headline tiles ("stats" in the prototype), each a way into the detail. */
export function KpiStrip({ go }: { go: (t: Tab, focus?: string) => void }) {
	const { totalW, meter, meterLive, today, source, channels, doorOpen, loggerLive, reading, now } = useSite();
	const w = useTween(totalW ?? null);
	const kwh = useTween(today.kwh ?? null);
	const hist = meter.powerHistory.filter(p => p.at >= now - 10 * 60_000).map(p => p.w);
	const peak = hist.length ? Math.max(...hist) : undefined;
	const door = reading(DOOR_SIGNAL);
	const dgOn = (channels.find(c => c.id === KETTLE.id)?.w ?? 0) >= 1;
	return (
		<div className="stats kpi15">
			<button className="card stat" onClick={() => go("controls")}>
				<div className="lbl">
					Power now <I n="bolt" />
				</div>
				<div className="val">
					{meterLive && w != null ? kw(w / 1000, 2) : "—"}
					<small> kW</small>
				</div>
				<div className="kpispark15">
					<Sparkline values={hist} width={200} height={34} />
				</div>
				<div className="foot">{peak != null ? `Peak ${power(peak)} in the last 10 min` : "Waiting for the meter"}</div>
			</button>
			<div className="card stat">
				<div className="lbl" title={today.note}>
					{today.label} <I n="chart" />
				</div>
				<div className="val">
					{kwh == null ? "—" : kwh.toFixed(2)}
					<small> kWh</small>
				</div>
				<div className="foot">Meter total {fixed(meter.metering?.data.e, 1)} kWh</div>
			</div>
			<div className={`card stat src15 ${source}`}>
				<div className="lbl">
					Power source <I n={source === "battery" ? "ups" : "grid"} />
				</div>
				<div className="val">{source === "battery" ? "Battery" : "Grid"}</div>
				<div className="srcbar15" aria-hidden="true">
					<i className={source === "grid" ? "on" : ""}>Grid</i>
					<i className={source === "battery" ? "on" : ""}>Battery</i>
					<i className={dgOn ? "dg" : ""}>DG</i>
				</div>
				<div className="foot">{!meter.aux ? "Waiting for the meter" : dgOn ? "Supplying the site · DG feeds the kettle" : "Supplying the site now"}</div>
			</div>
			<button className={`card stat ${doorOpen ? "warn15" : ""}`} onClick={() => go("deepdive", DOOR_SIGNAL)}>
				<div className="lbl">
					Main DB door <I n="panel" />
				</div>
				<div className="val" style={{ color: doorOpen ? "var(--amber)" : undefined }}>
					{doorOpen == null ? "—" : doorOpen ? "Open" : "Closed"}
				</div>
				<div className="foot">
					{!loggerLive ? "Sensor not reporting" : door ? `Updated ${ago(door.t, now)}` : "Waiting"}
				</div>
			</button>
		</div>
	);
}

/** R / Y / B phase balance from raw/<meter>. */
export function PhaseCard() {
	const { meter, meterLive } = useSite();
	const m = meter.metering?.data;
	const num = (k: string) => (typeof m?.[k] === "number" ? (m[k] as number) : undefined);
	const rows = PHASES.map(p => ({
		p,
		w: Math.max(0, num(`a${p.key}`) ?? 0),
		v: num(`v${p.key}`),
		c: num(`c${p.key}`),
		pf: num(`pf${p.key}`),
	}));
	const max = Math.max(1, ...rows.map(r => r.w));
	const total = rows.reduce((a, r) => a + r.w, 0) || 1;
	const color = { r: "var(--red)", y: "var(--amber)", b: "var(--blue)" } as const;
	return (
		<section className="card v6panel">
			<div className="v6head">
				<div>
					<h2>Phase balance</h2>
					<p>
						{fixed(m?.f, 2)} Hz · PF {fixed(m?.pf, 2)}
					</p>
				</div>
				<span className="v6tag">{meterLive ? "Live" : "Waiting"}</span>
			</div>
			<div className="phases15">
				{rows.map(r => (
					<div key={r.p.key} className="phase15">
						<div className="phase15-head">
							<span className="phase15-dot" style={{ background: color[r.p.key] }} />
							<b>{r.p.name} phase</b>
							<span className="small">{Math.round((r.w / total) * 100)}% of load</span>
							<strong>{power(r.w)}</strong>
						</div>
						<div className="phase15-bar">
							<i style={{ width: `${(r.w / max) * 100}%`, background: color[r.p.key] }} />
						</div>
						<div className="phase15-meta">
							<span>{fixed(r.v, 1)} V</span>
							<span>{fixed(r.c, 2)} A</span>
							<span>PF {fixed(r.pf == null ? undefined : Math.abs(r.pf), 2)}</span>
						</div>
					</div>
				))}
			</div>
		</section>
	);
}

const EVENT_ICON: Record<EventKind, string> = { door: "panel", source: "bolt", logger: "wifi", meter: "panel", command: "settings", alert: "alert" };
const FILTERS: [string, EventKind[] | null][] = [
	["All", null],
	["Alerts", ["alert"]],
	["Door", ["door"]],
	["Power", ["source", "command"]],
	["Devices", ["logger", "meter"]],
];

/** What changed while the page was open. */
export function ActivityFeed() {
	const { events, now } = useSite();
	const [f, setF] = useState("All");
	const kinds = FILTERS.find(x => x[0] === f)![1];
	const list = events.filter(e => !kinds || kinds.includes(e.kind));
	return (
		<section className="card v6panel">
			<div className="v6head">
				<div>
					<h2>What just happened</h2>
					<p>Changes seen since this page opened. Not stored.</p>
				</div>
				<div className="seg" role="group" aria-label="Filter activity">
					{FILTERS.map(([l]) => (
						<button key={l} aria-pressed={f === l} onClick={() => setF(l)}>
							{l}
						</button>
					))}
				</div>
			</div>
			<ul className="feed15">
				{list.length ? (
					list.slice(0, 12).map((e: SiteEvent) => (
						<li key={e.id} className={`feed15-item ${e.tone}`}>
							<span className="feed15-ic">
								<I n={EVENT_ICON[e.kind]} />
							</span>
							<div>
								<b>{e.title}</b>
								<small>{e.sub}</small>
							</div>
							<time title={`${istHm(e.at)} IST`}>{ago(e.at, now)}</time>
						</li>
					))
				) : (
					<li className="feed15-empty">Nothing yet. Alerts, door changes, source switches and commands appear here as they happen.</li>
				)}
			</ul>
		</section>
	);
}
