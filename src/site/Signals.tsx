import { useEffect, useState } from "react";
import { ASSETS, DOOR_HINT, DOOR_OPEN_VALUE, SITE, doorLabel, isDoorOpen, type AssetDef } from "../config";
import { ago, fixed, istTime } from "../format";
import type { Point } from "../mqtt/useLoggerFeed";
import { I } from "../ui/kit";
import { RadialGauge, Sparkline, TimeChart, useFlash, useTween } from "../ui/viz";
import { useSite } from "./SiteData";

type State = { label: string; cls: "normal" | "review" | "critical" | "unknown" };

/**
 * No site limits are configured for these signals yet, so a card's state is
 * about the data itself: live, stale, no value, or not received.
 */
function readingState(p: Point | undefined, kind: AssetDef["signal"]["kind"]): State {
	if (!p) return { label: "Waiting for first reading", cls: "unknown" };
	if (p.v == null) return { label: "Sensor sent no value", cls: "review" };
	if (kind === "door") return isDoorOpen(p.v) ? { label: "Door open", cls: "review" } : { label: "Door closed", cls: "normal" };
	return { label: "Live reading", cls: "normal" };
}

function useSignal(a: AssetDef) {
	const { reading, logger, loggerLive, now } = useSite();
	const p = reading(a.signal.signalId);
	let st = readingState(p, a.signal.kind);
	// Staleness is judged by receive time: logger clocks can be skewed.
	if (p && !loggerLive) st = { label: `No data for ${ago(logger.lastAt, now).replace(" ago", "")}`, cls: "review" };
	const series = logger.series[a.signal.signalId] ?? [];
	const flash = useFlash(p?.t);
	return { p, st, series, flash };
}

/** Change over the session's last minute, for the trend chip. */
function trend(series: Point[], decimals: number, unit: string) {
	const pts = series.filter(p => p.v != null) as { t: number; v: number }[];
	if (pts.length < 2) return null;
	const last = pts.at(-1)!;
	const base = pts.find(p => p.t >= last.t - 60_000) ?? pts[0];
	const d = last.v - base.v;
	const eps = Math.pow(10, -decimals) / 2;
	const dir = Math.abs(d) < eps ? "flat" : d > 0 ? "up" : "down";
	return { dir, text: `${dir === "flat" ? "Steady" : (d > 0 ? "+" : "−") + Math.abs(d).toFixed(decimals) + " " + unit} · 1 min` };
}

function TrendChip({ t }: { t: ReturnType<typeof trend> }) {
	if (!t) return null;
	return (
		<span className={`trend15 ${t.dir}`}>
			<svg viewBox="0 0 12 12" aria-hidden="true">
				{t.dir === "flat" ? <path d="M2 6h8" /> : t.dir === "up" ? <path d="M2 8l4-4 4 4" /> : <path d="M2 4l4 4 4-4" />}
			</svg>
			{t.text}
		</span>
	);
}

function CardFoot({ a, p, series }: { a: AssetDef; p?: Point; series: Point[] }) {
	const { now } = useSite();
	return (
		<div className="resource-foot9">
			<span>{p ? `${istTime(p.t)} IST · ${ago(p.t, now)}` : SITE.loggerTopic}</span>
			{a.signal.kind !== "door" ? (
				<Sparkline values={series.slice(-60).map(x => x.v ?? NaN)} width={96} height={26} />
			) : (
				<span className="small">{a.plc}</span>
			)}
		</div>
	);
}

function Head({ a, cls }: { a: AssetDef; cls: string }) {
	return (
		<div className="resource-head9">
			<span className="resource-icon9">
				<I n={a.icon} />
			</span>
			<div style={{ flex: 1, minWidth: 0 }}>
				<h3>{a.assetName}</h3>
				<small>
					{a.signal.signalId} · {a.assetType}
				</small>
			</div>
			<span className={`pulse15 ${cls}`} title="Receiving live readings" />
		</div>
	);
}

function cardClass(st: State, flash: boolean, onClick?: unknown) {
	return `card resource-card9 sig15 ${st.cls === "normal" ? "" : st.cls}${flash ? " flash15" : ""}${onClick ? " click15" : ""}`;
}

type CardProps = { a: AssetDef; onOpen?: () => void };

function LevelCard({ a, onOpen }: CardProps) {
	const { p, st, series, flash } = useSignal(a);
	const v = useTween(p?.v ?? null);
	const pct = v == null ? null : Math.max(0, Math.min(100, v));
	return (
		<article className={cardClass(st, flash, onOpen)} onClick={onOpen}>
			<Head a={a} cls={st.cls} />
			<div className="resource-body9">
				<div className="tank-shell9 tank15" aria-hidden="true">
					<div className="tank-fill9" style={{ height: `${pct ?? 0}%` }}>
						<svg className="wave15" viewBox="0 0 200 20" preserveAspectRatio="none">
							<path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 V20 H0Z" />
						</svg>
					</div>
					<span>{pct == null ? "—" : `${pct.toFixed(0)}%`}</span>
				</div>
				<div>
					<strong className="resource-value9">
						{fixed(v, 1)} <small>%</small>
					</strong>
					<p>{a.signal.signalName} · capacity not configured</p>
					<TrendChip t={trend(series, 1, "%")} />
					<span className={`resource-state9 ${st.cls}`} style={{ marginTop: 8 }}>
						{st.label}
					</span>
				</div>
			</div>
			<CardFoot a={a} p={p} series={series} />
		</article>
	);
}

function GaugeCard({ a, onOpen }: CardProps) {
	const { p, st, series, flash } = useSignal(a);
	const { min = 0, max = 100, unit, kind } = a.signal;
	const decimals = kind === "pressure" ? 2 : 1;
	const color = kind === "temperature" ? "var(--amber)" : "var(--blue)";
	return (
		<article className={cardClass(st, flash, onOpen)} onClick={onOpen}>
			<Head a={a} cls={st.cls} />
			<div className="gaugewrap15">
				<RadialGauge value={p?.v ?? null} min={min} max={max} unit={unit} decimals={decimals} color={color} />
			</div>
			<div className="x14row" style={{ justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
				<TrendChip t={trend(series, decimals, unit)} />
				<span className={`resource-state9 ${st.cls}`}>{st.label}</span>
			</div>
			<CardFoot a={a} p={p} series={series} />
		</article>
	);
}

function doorStats(series: Point[], current: number | null | undefined) {
	let since: number | undefined;
	for (let i = series.length - 1; i >= 0; i--) {
		if (series[i].v !== current) break;
		since = series[i].t;
	}
	let openings = 0;
	for (let i = 1; i < series.length; i++)
		if (series[i - 1].v != null && !isDoorOpen(series[i - 1].v!) && series[i].v === DOOR_OPEN_VALUE) openings++;
	return { since, openings };
}

function DoorCard({ a, onOpen }: CardProps) {
	const { p, st, series, flash } = useSignal(a);
	const { now } = useSite();
	const open = p?.v != null && isDoorOpen(p.v);
	const { since, openings } = doorStats(series, p?.v);
	const strip = series.slice(-40);
	return (
		<article className={cardClass(st, flash, onOpen)} onClick={onOpen}>
			<Head a={a} cls={st.cls} />
			<div className="resource-body9" style={{ alignItems: "center" }}>
				<div className={`door15 ${open ? "open" : ""} ${p?.v == null ? "unk" : ""}`} aria-hidden="true">
					<div className="door15-frame">
						<div className="door15-leaf">
							<i />
						</div>
					</div>
				</div>
				<div>
					<strong className="resource-value9" style={{ color: open ? "var(--amber)" : undefined }}>
						{p?.v == null ? "—" : open ? "Open" : "Closed"}
					</strong>
					<p>
						{p?.v == null
							? `Door Open Sensor · ${DOOR_HINT}`
							: since && since !== series[0]?.t
								? `For ${ago(since, now).replace(" ago", "")}`
								: "Since this page opened"}
					</p>
					<p>
						{openings} opening{openings === 1 ? "" : "s"} this session
					</p>
					<span className={`resource-state9 ${st.cls}`} style={{ marginTop: 6 }}>
						{st.label}
					</span>
				</div>
			</div>
			<div className="doorstrip15" title="Last 40 readings: amber = open">
				{strip.map((x, i) => (
					<i key={i} className={x.v == null ? "" : isDoorOpen(x.v) ? "o" : "c"} />
				))}
			</div>
			<CardFoot a={a} p={p} series={series} />
		</article>
	);
}

export function SignalCard({ a, onOpen }: CardProps) {
	switch (a.signal.kind) {
		case "level":
			return <LevelCard a={a} onOpen={onOpen} />;
		case "door":
			return <DoorCard a={a} onOpen={onOpen} />;
		default:
			return <GaugeCard a={a} onOpen={onOpen} />;
	}
}

export function SignalGrid({ onOpen }: { onOpen?: (signalId: string) => void }) {
	return (
		<div className="siggrid15">
			{ASSETS.map(a => (
				<SignalCard key={a.assetId} a={a} onOpen={onOpen ? () => onOpen(a.signal.signalId) : undefined} />
			))}
		</div>
	);
}

export function SignalsIntro({ action }: { action?: React.ReactNode }) {
	const { logger, loggerLive, now } = useSite();
	return (
		<div className="module-intro9">
			<div>
				<span className="v6tag">PLC inputs · logger {SITE.loggerId}</span>
				<h2>Door, temperature, water level and pressure.</h2>
				<p>
					<span className={`pulse15 inline ${loggerLive ? "normal" : "review"}`} />
					{logger.lastAt
						? `${loggerLive ? "Live" : "Not reporting"} · last message ${ago(logger.lastAt, now)} · ${logger.messages} this session`
						: `Waiting for the first message on ${SITE.loggerTopic}`}
				</p>
			</div>
			{action}
		</div>
	);
}

/* ── Deep dive ────────────────────────────────────────────────────────── */

const WINDOWS: [string, number][] = [
	["1 min", 60_000],
	["5 min", 5 * 60_000],
	["15 min", 15 * 60_000],
	["All", Infinity],
];

function stats(points: Point[]) {
	const v = points.map(p => p.v).filter((x): x is number => x != null);
	if (!v.length) return null;
	return { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length };
}

function SignalTrend({ a, win, all }: { a: AssetDef; win: number; all: Point[] }) {
	const { now } = useSite();
	const lastT = all.at(-1)?.t ?? now;
	const pts = win === Infinity ? all : all.filter(p => p.t >= lastT - win);
	const door = a.signal.kind === "door";
	const s = stats(pts);
	const d = a.signal.kind === "pressure" ? 3 : 2;
	const color = a.signal.kind === "temperature" ? "var(--amber)" : a.signal.kind === "door" ? "var(--v2g14)" : a.signal.kind === "level" ? "var(--blue)" : "var(--accent)";
	const { openings } = doorStats(pts, pts.at(-1)?.v);
	return (
		<section className="alignedchart" id={`trend-${a.signal.signalId}`}>
			<header>
				<h3>
					<span className="resource-icon9 mini15">
						<I n={a.icon} />
					</span>
					{a.assetName} · {a.signal.signalName}
				</h3>
				<small>{door ? DOOR_HINT : a.signal.unit}</small>
			</header>
			<div className="tstats15">
				{door ? (
					<>
						<span>
							<small>Now</small>
							<b>{pts.at(-1)?.v == null ? "—" : doorLabel(pts.at(-1)!.v!)}</b>
						</span>
						<span>
							<small>Openings</small>
							<b>{openings}</b>
						</span>
						<span>
							<small>Readings</small>
							<b>{pts.length}</b>
						</span>
					</>
				) : (
					<>
						<span>
							<small>Now</small>
							<b>
								{fixed(pts.at(-1)?.v, d)} {a.signal.unit}
							</b>
						</span>
						<span>
							<small>Min</small>
							<b>{fixed(s?.min, d)}</b>
						</span>
						<span>
							<small>Average</small>
							<b>{fixed(s?.avg, d)}</b>
						</span>
						<span>
							<small>Max</small>
							<b>{fixed(s?.max, d)}</b>
						</span>
						<span>
							<small>Readings</small>
							<b>{s?.n ?? 0}</b>
						</span>
					</>
				)}
			</div>
			<TimeChart points={pts} unit={a.signal.unit} step={door} label={door ? doorLabel : undefined} color={color} />
		</section>
	);
}

export function DeepDive({ focus }: { focus?: string | null }) {
	const { logger, now } = useSite();
	const [win, setWin] = useState(5 * 60_000);
	const [paused, setPaused] = useState<{ series: typeof logger.series; at: number } | null>(null);
	const series = paused?.series ?? logger.series;
	const openTrend = (id: string) => {
		const el = document.getElementById(`trend-${id}`);
		el?.scrollIntoView({ behavior: "smooth", block: "center" });
		el?.classList.remove("spot15");
		void el?.offsetWidth;
		el?.classList.add("spot15");
	};
	// Arriving from an overview card: bring its trend into view once.
	useEffect(() => {
		if (!focus) return;
		const id = setTimeout(() => openTrend(focus), 120);
		return () => clearTimeout(id);
	}, [focus]);
	return (
		<>
			<SignalsIntro />
			<SignalGrid onOpen={openTrend} />
			<section className="card v6panel mt">
				<div className="v6head">
					<div>
						<h2>Live trends</h2>
						<p>
							Every message on {SITE.loggerTopic}, on the logger's own timestamps. Hover or use ← → on a chart to read a
							point. Kept only while this page is open.
						</p>
					</div>
					<div className="v6controls">
						<div className="seg" role="group" aria-label="Time window">
							{WINDOWS.map(([l, ms]) => (
								<button key={l} aria-pressed={win === ms} onClick={() => setWin(ms)}>
									{l}
								</button>
							))}
						</div>
						<button className="btn sm" aria-pressed={!!paused} onClick={() => setPaused(p => (p ? null : { series: logger.series, at: Date.now() }))}>
							<I n={paused ? "play" : "pause"} />
							{paused ? "Resume" : "Freeze"}
						</button>
					</div>
				</div>
				{paused && <div className="controlwarning">Frozen at {istTime(paused.at)} IST · new readings keep arriving and appear when you resume.</div>}
				<div className="alignedcharts">
					{ASSETS.map(a => (
						<SignalTrend key={a.assetId} a={a} win={win} all={series[a.signal.signalId] ?? []} />
					))}
				</div>
			</section>
			<section className="card v6panel mt">
				<div className="v6head">
					<div>
						<h2>Signal register</h2>
						<p>
							Site {SITE.siteId} · {SITE.siteName} · Logger {SITE.loggerId}
						</p>
					</div>
				</div>
				<div className="tblwrap11">
					<table className="tbl11">
						<thead>
							<tr>
								<th>Asset</th>
								<th>Asset type</th>
								<th>Signal</th>
								<th>Signal type</th>
								<th>PLC</th>
								<th>Latest</th>
							</tr>
						</thead>
						<tbody>
							{ASSETS.map(a => {
								const p = logger.series[a.signal.signalId]?.at(-1);
								return (
									<tr key={a.assetId} className="rowlink15" onClick={() => openTrend(a.signal.signalId)}>
										<td>
											<b>{a.assetName}</b>
											<small>{a.assetId}</small>
										</td>
										<td>{a.assetType}</td>
										<td>
											<b>{a.signal.signalName}</b>
											<small>{a.signal.signalId}</small>
										</td>
										<td>{a.signal.signalType}</td>
										<td>{a.plc}</td>
										<td>
											<b>
												{p == null
													? "—"
													: p.v == null
														? "No value"
														: a.signal.kind === "door"
															? doorLabel(p.v)
															: `${p.v} ${a.signal.unit}`}
											</b>
											<small>{p ? ago(p.t, now) : "Not received"}</small>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</section>
			<RawMessage />
		</>
	);
}

function RawMessage() {
	const { logger } = useSite();
	const [copied, setCopied] = useState(false);
	const text = logger.lastPayload ? JSON.stringify(logger.lastPayload, null, 2) : "—";
	return (
		<section className="card v6panel mt">
			<div className="v6head">
				<div>
					<h2>Last message</h2>
					<p>{logger.lastAt ? `Received ${istTime(logger.lastAt)} IST` : "Nothing received yet."}</p>
				</div>
				<button
					className="btn sm"
					disabled={!logger.lastPayload}
					onClick={() => {
						navigator.clipboard?.writeText(text).then(() => {
							setCopied(true);
							setTimeout(() => setCopied(false), 1500);
						});
					}}
				>
					<I n={copied ? "check" : "down"} />
					{copied ? "Copied" : "Copy JSON"}
				</button>
			</div>
			<pre className="routes11">{text}</pre>
		</section>
	);
}
