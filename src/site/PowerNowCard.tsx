import { useEffect, useRef, useState } from "react";
import { METER_ID } from "../config";
import { kw, power } from "../format";
import type { Channel, SourceId } from "../live/channels";
import { I, useUi } from "../ui/kit";
import { ApplianceSheet } from "./Appliances";
import { useSite } from "./SiteData";

interface Src {
	key: SourceId;
	name: string;
	icon: string;
	cssVar: string;
	/** kW now. */
	v: number;
	label: string;
}
interface Dest {
	key: string;
	name: string;
	icon: string;
	v: number;
	channel?: Channel;
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function bezierPoint(t: number, a: P, b: P, c: P, d: P): P {
	const u = 1 - t;
	return {
		x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
		y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
	};
}
interface P {
	x: number;
	y: number;
}

/** Top three channels by power, then everything else as one "Other loads". */
function destinations(channels: Channel[], totalKw: number): Dest[] {
	const named = channels
		.filter(c => c.id !== "other" && (c.w ?? 0) > 1)
		.sort((a, b) => (b.w ?? 0) - (a.w ?? 0))
		.slice(0, 3);
	const top = named.map(c => ({ key: c.id, name: c.name, icon: c.icon, v: (c.w ?? 0) / 1000, channel: c }));
	const rest = Math.max(0, totalKw - top.reduce((a, d) => a + d.v, 0));
	return [...top, { key: "remaining", name: "Other loads", icon: "plug", v: rest }];
}

/**
 * "Power right now" from the prototype: flowing strands from the active source
 * to the biggest loads, with widths and speeds following live power.
 * Source: battery when auxData/13408 aux1 = 1, otherwise grid.
 */
export function PowerNowCard() {
	const { totalW, channels, source, meterLive, meter } = useSite();
	const { openSheet } = useUi();
	const [paused, setPaused] = useState(false);

	const totalKw = (totalW ?? 0) / 1000;
	const hasData = meter.appliance != null || meter.metering != null;
	const sources: Src[] = [
		{ key: "grid", name: "Grid", icon: "grid", cssVar: "--grid", v: source === "grid" ? totalKw : 0, label: "" },
		{ key: "battery", name: "Battery", icon: "ups", cssVar: "--bat14", v: source === "battery" ? totalKw : 0, label: "" },
		{ key: "dg", name: "DG", icon: "dg", cssVar: "--dg", v: 0, label: "No input" },
	].map(s => ({ ...s, key: s.key as SourceId, label: s.label || (s.v > 0.0005 ? `${kw(s.v, 2)} kW` : "Standby") }));
	const dests = hasData ? destinations(channels, totalKw) : [];

	const model = useRef({ sources, dests, load: totalKw, paused });
	model.current = { sources, dests, load: totalKw, paused };

	const stageRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current,
			stage = stageRef.current;
		if (!canvas || !stage) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		let w = 0,
			h = 0,
			raf = 0,
			clock = 0,
			lastFrame = 0;
		const levels: Record<string, number> = {};
		const laneCounts: Record<string, number> = {};
		const resize = () => {
			const r = stage.getBoundingClientRect(),
				dpr = Math.min(devicePixelRatio || 1, 2);
			w = r.width;
			h = r.height;
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		const ro = new ResizeObserver(resize);
		ro.observe(stage);
		resize();

		const frame = (t: number) => {
			const m = model.current;
			const delta = lastFrame ? Math.min(64, t - lastFrame) : 16;
			lastFrame = t;
			if (!document.hidden && !m.paused && !reduceMotion()) clock += delta;
			const smooth = (key: string, target: number) => {
				const old = levels[key] ?? target;
				return (levels[key] = old + (target - old) * (1 - Math.exp(-delta / 1200)));
			};
			const dest = m.dests.map(d => ({ ...d, v: smooth("load:" + d.key, d.v) }));
			const srcs = m.sources.map((s, i) => ({
				...s,
				v: smooth("source:" + s.key, s.v),
				y: ((i + 0.5) / m.sources.length) * h,
				color: cssColor(s.cssVar),
			}));
			const load = Math.max(m.load, 0.0001);
			ctx.clearRect(0, 0, w, h);
			const left = w > 500 ? 128 : 99,
				right = w - (w > 500 ? 145 : 119),
				span = Math.max(45, right - left);
			const active = srcs.filter(s => s.v > load * 0.002);
			for (let si = 0; si < active.length; si++) {
				const src = active[si],
					sourceShare = src.v / load;
				for (let di = 0; di < dest.length; di++) {
					const d = dest[di];
					if (d.v <= load * 0.002) continue;
					const share = d.v / load,
						laneKey = src.key + ":" + d.key;
					const count = (laneCounts[laneKey] ??= Math.max(2, Math.round(3 + 9 * Math.sqrt(share * sourceShare))));
					for (let lane = 0; lane < count; lane++) {
						const phase = lane * 1.173 + di * 0.73 + si * 1.29,
							offset = (lane - (count - 1) / 2) * 3.1,
							breath = Math.sin(clock * 0.00032 + phase) * 2;
						const a = { x: left, y: src.y + offset * 0.58 },
							endY = ((di + 0.5) / dest.length) * h;
						const dpt = { x: right, y: endY + offset * 0.65 };
						const p1 = { x: left + span * 0.33, y: src.y + offset * 1.5 + breath + Math.sin(phase) * 9 },
							p2 = { x: left + span * 0.68, y: endY + offset * 1.6 - breath + Math.cos(phase) * 8 };
						ctx.beginPath();
						ctx.moveTo(a.x, a.y);
						ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, dpt.x, dpt.y);
						ctx.strokeStyle = src.color;
						ctx.lineWidth = 0.7 + share * 0.65;
						ctx.globalAlpha = 0.045 + sourceShare * 0.04;
						ctx.stroke();
						const speed = 0.000045 * (0.75 + Math.sqrt(share)),
							progress = (((clock * speed + phase * 0.159) % 1) + 1) % 1,
							tail = 0.2 + share * 0.11,
							start = progress - tail;
						for (let streak = 0; streak < 13; streak++) {
							const ta = start + (tail * streak) / 13,
								tb = start + (tail * (streak + 1)) / 13;
							if (ta < 0 || tb > 1) continue;
							const p = bezierPoint(ta, a, p1, p2, dpt),
								q = bezierPoint(tb, a, p1, p2, dpt);
							ctx.beginPath();
							ctx.moveTo(p.x, p.y);
							ctx.lineTo(q.x, q.y);
							ctx.lineCap = "round";
							ctx.strokeStyle = src.color;
							const env = Math.sin((Math.PI * (streak + 0.5)) / 13);
							ctx.lineWidth = (0.7 + Math.sqrt(share) * 1.4) * env;
							ctx.globalAlpha = (0.14 + sourceShare * 0.26) * env;
							ctx.stroke();
						}
					}
				}
			}
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);
		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
		};
	}, [hasData]);

	return (
		<section className="card windcard compact">
			<div className="windhead">
				<div>
					<h2>Power right now</h2>
					<p>Your site is using</p>
					<div className="windnumber">
						<span>{hasData ? kw(totalKw, 2) : "—"}</span>
						<small>{hasData ? "kW" : "No current reading"}</small>
					</div>
				</div>
				<span className="windtag">{meterLive ? `LIVE · METER ${METER_ID}` : `METER ${METER_ID} · WAITING`}</span>
			</div>
			{hasData ? (
				<>
					<div className="wind-stage" ref={stageRef}>
						<canvas ref={canvasRef} aria-hidden="true" />
						<div className="windsources">
							{sources.map(s => (
								<div key={s.key} className={`windlabel${s.v > 0.0005 ? "" : " inactive"}`}>
									<span className="windicon">
										<I n={s.icon} />
									</span>
									<span>
										<b>{s.name}</b>
										<small>{s.label}</small>
									</span>
								</div>
							))}
						</div>
						<div className="windloads">
							{dests.map(d => (
								<button
									key={d.key}
									className="windlabel"
									aria-label={`Inspect ${d.name}`}
									onClick={() => d.channel && openSheet(<ApplianceSheet id={d.channel.id} />)}
								>
									<span>
										<b>{d.name}</b>
										<small>{power(d.v * 1000)}</small>
									</span>
									<span className="windicon">
										<I n={d.icon} />
									</span>
								</button>
							))}
						</div>
					</div>
					<div className="windcaption">
						<span>
							Source from auxData/{METER_ID}: aux1 = 1 means battery, otherwise grid. Strands follow live power.
						</span>
						<button aria-pressed={paused} onClick={() => setPaused(p => !p)}>
							<I n={paused ? "play" : "pause"} />
							<span>{paused ? "Play motion" : "Pause motion"}</span>
						</button>
					</div>
				</>
			) : (
				<div className="empty">
					<strong>Waiting for meter {METER_ID}.</strong>Equipment states stay unknown until the first reading arrives.
				</div>
			)}
		</section>
	);
}
