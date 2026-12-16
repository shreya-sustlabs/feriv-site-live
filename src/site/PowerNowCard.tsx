import { useEffect, useRef, useState } from "react";
import { KETTLE } from "../config";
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
	/** Right-hand text; the power unless the load isn't reporting. */
	label: string;
	/** Fixed source (the kettle on DG); otherwise the main supply. */
	source?: SourceId;
	channel?: Channel;
}

/** Segments that make up one moving streak. */
const STREAK = 13;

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

/** A load takes a higher row only when it draws this much more (W, or share), so near-equal loads don't keep swapping. */
const SWAP_MIN_W = 10,
	SWAP_SHARE = 0.1;

/** Channel ids by power, highest first, starting from the previous order. */
function orderByPower(channels: Channel[], prev: readonly string[]): string[] {
	const w = new Map(channels.map(c => [c.id, c.w ?? 0]));
	const order = prev.filter(id => w.has(id));
	for (const c of channels) if (!order.includes(c.id)) order.push(c.id);
	for (let swapped = true; swapped; ) {
		swapped = false;
		for (let i = 0; i + 1 < order.length; i++) {
			const up = w.get(order[i])!,
				down = w.get(order[i + 1])!;
			if (down > up + Math.max(SWAP_MIN_W, SWAP_SHARE * up)) {
				[order[i], order[i + 1]] = [order[i + 1], order[i]];
				swapped = true;
			}
		}
	}
	return order;
}

/** Top three channels, everything else on the main supply as "Other loads", then the kettle on DG. */
function destinations(channels: Channel[], order: readonly string[], totalKw: number): Dest[] {
	const byId = new Map(channels.map(c => [c.id, c]));
	const top: Dest[] = order
		.map(id => byId.get(id)!)
		.filter(c => (c.w ?? 0) > 1)
		.slice(0, 3)
		.map(c => ({ key: c.id, name: c.name, icon: c.icon, v: (c.w ?? 0) / 1000, label: power(c.w), channel: c }));
	const rest = Math.max(0, totalKw - top.reduce((a, d) => a + d.v, 0));
	const list: Dest[] = [...top, { key: "remaining", name: "Other loads", icon: "plug", v: rest, label: power(rest * 1000) }];
	const k = byId.get(KETTLE.id);
	if (k)
		list.push({
			key: k.id,
			name: k.name,
			icon: k.icon,
			v: (k.w ?? 0) / 1000,
			label: k.w === undefined ? "No reading" : power(k.w),
			source: k.source,
			channel: k,
		});
	return list;
}

/**
 * "Power right now" from the prototype: flowing strands from the active source
 * to the biggest loads, with widths and speeds following live power.
 * Main supply: battery when auxData/13408 aux1 = 1, otherwise grid. The DG feeds
 * the kettle, which has its own meter and is not in the headline total.
 */
export function PowerNowCard() {
	const { totalW, channels, source, meterLive, meter, kettleAlarm } = useSite();
	const { openSheet } = useUi();
	const [paused, setPaused] = useState(false);

	const totalKw = (totalW ?? 0) / 1000;
	const hasData = meter.appliance != null || meter.metering != null;
	const kettleW = channels.find(c => c.id === KETTLE.id)?.w;
	const sources: Src[] = [
		{ key: "grid", name: "Grid", icon: "grid", cssVar: "--grid", v: source === "grid" ? totalKw : 0, label: "" },
		{ key: "battery", name: "Battery", icon: "ups", cssVar: "--bat14", v: source === "battery" ? totalKw : 0, label: "" },
		{ key: "dg", name: "DG", icon: "dg", cssVar: "--dg", v: (kettleW ?? 0) / 1000, label: kettleW === undefined ? "No reading" : "" },
	].map(s => ({ ...s, key: s.key as SourceId, label: s.label || (s.v > 0.0005 ? `${kw(s.v, 2)} kW` : "Standby") }));
	const ranked = channels.filter(c => c.id !== "other" && !c.source);
	const [order, setOrder] = useState<string[]>([]);
	const nextOrder = orderByPower(ranked, order);
	// Re-ordering a settled order gives the same order, so this stops after one extra render.
	if (nextOrder.join() !== order.join()) setOrder(nextOrder);
	const dests = hasData ? destinations(channels, nextOrder, totalKw) : [];

	const model = useRef({ sources, dests, paused });
	model.current = { sources, dests, paused };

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
		/** Row position per load, so a reorder glides. */
		const rows: Record<string, number> = {};
		/** Distance travelled per strand bundle, in crossings. Accumulated, so a speed change never moves a streak. */
		const travel: Record<string, number> = {};
		const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

		// Reading a CSS variable forces a style pass, so do it only when the theme changes.
		const colors: Record<string, string> = {};
		const readColors = () => {
			const css = getComputedStyle(document.documentElement);
			for (const s of model.current.sources) colors[s.key] = css.getPropertyValue(s.cssVar).trim();
		};
		readColors();
		const themeAttr = new MutationObserver(readColors);
		themeAttr.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
		const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
		systemDark.addEventListener("change", readColors);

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
			const step = m.paused || motion.matches ? 0 : delta;
			clock += step;
			const ease = (store: Record<string, number>, key: string, target: number, ms: number) => {
				const old = store[key] ?? target;
				return (store[key] = old + (target - old) * (1 - Math.exp(-delta / ms)));
			};
			const dest = m.dests.map((d, i) => ({
				...d,
				v: ease(levels, "load:" + d.key, d.v, 1200),
				row: ease(rows, d.key, (i + 0.5) / m.dests.length, 180) * h,
			}));
			const srcs = m.sources.map((s, i) => ({
				...s,
				v: ease(levels, "source:" + s.key, s.v, 1200),
				y: ((i + 0.5) / m.sources.length) * h,
			}));
			const load = Math.max(
				dest.reduce((a, d) => a + d.v, 0),
				0.0001,
			);
			// Grid and battery share the main loads (both show briefly during a changeover).
			const own = new Set(dest.map(d => d.source).filter(Boolean));
			const main = Math.max(
				srcs.reduce((a, s) => a + (own.has(s.key) ? 0 : s.v), 0),
				0.0001,
			);
			ctx.clearRect(0, 0, w, h);
			ctx.lineCap = "round";
			const left = w > 500 ? 128 : 99,
				right = w - (w > 500 ? 145 : 119),
				span = Math.max(45, right - left);
			srcs.forEach((src, si) => {
				dest.forEach((d, di) => {
					if (d.source ? d.source !== src.key : own.has(src.key)) return;
					const sourceShare = d.source ? 1 : src.v / main,
						share = d.v / load;
					if (share <= 0.002 || sourceShare <= 0.002) return;
					const key = src.key + ":" + d.key,
						tail = 0.2 + share * 0.11,
						// Streaks run until their tail has left the strand, then start again off its left end.
						run = 1 + tail;
					travel[key] = (travel[key] ?? 0) + (step * 0.000045 * (0.75 + Math.sqrt(share))) / run;

					// Strands come and go one at a time: the last one fades by the fractional part.
					const lanes = Math.max(2, 3 + 9 * Math.sqrt(share * sourceShare)),
						full = Math.floor(lanes);
					const geometry = Array.from({ length: Math.ceil(lanes) }, (_, lane) => {
						const phase = lane * 1.173 + di * 0.73 + si * 1.29,
							offset = (lane - (lanes - 1) / 2) * 3.1,
							breath = Math.sin(clock * 0.00032 + phase) * 2;
						const progress = ((travel[key] + phase * 0.159) % 1) * run;
						return {
							a: { x: left, y: src.y + offset * 0.58 },
							p1: { x: left + span * 0.33, y: src.y + offset * 1.5 + breath + Math.sin(phase) * 9 },
							p2: { x: left + span * 0.68, y: d.row + offset * 1.6 - breath + Math.cos(phase) * 8 },
							b: { x: right, y: d.row + offset * 0.65 },
							start: progress - tail,
						};
					});
					ctx.strokeStyle = colors[src.key];
					// One stroke per style for the whole bundle, instead of one per strand and segment.
					const draw = (strands: typeof geometry, alpha: number) => {
						if (!strands.length || alpha < 0.02) return;
						ctx.beginPath();
						for (const g of strands) {
							ctx.moveTo(g.a.x, g.a.y);
							ctx.bezierCurveTo(g.p1.x, g.p1.y, g.p2.x, g.p2.y, g.b.x, g.b.y);
						}
						ctx.lineWidth = 0.7 + share * 0.65;
						ctx.globalAlpha = (0.045 + sourceShare * 0.04) * alpha;
						ctx.stroke();
						for (let i = 0; i < STREAK; i++) {
							ctx.beginPath();
							for (const g of strands) {
								const ta = Math.max(0, g.start + (tail * i) / STREAK),
									tb = Math.min(1, g.start + (tail * (i + 1)) / STREAK);
								if (ta >= tb) continue;
								const p = bezierPoint(ta, g.a, g.p1, g.p2, g.b),
									q = bezierPoint(tb, g.a, g.p1, g.p2, g.b);
								ctx.moveTo(p.x, p.y);
								ctx.lineTo(q.x, q.y);
							}
							const env = Math.sin((Math.PI * (i + 0.5)) / STREAK);
							ctx.lineWidth = (0.7 + Math.sqrt(share) * 1.4) * env;
							ctx.globalAlpha = (0.14 + sourceShare * 0.26) * env * alpha;
							ctx.stroke();
						}
					};
					draw(geometry.slice(0, full), 1);
					draw(geometry.slice(full), lanes - full);
				});
			});
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);
		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
			themeAttr.disconnect();
			systemDark.removeEventListener("change", readColors);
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
				<span className="windtag">{meterLive ? "LIVE" : "WAITING"}</span>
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
									className={`windlabel${d.key === KETTLE.id && kettleAlarm ? " alarm15" : ""}`}
									aria-label={`Inspect ${d.name}`}
									onClick={() => d.channel && openSheet(<ApplianceSheet id={d.channel.id} />)}
								>
									<span>
										<b>{d.name}</b>
										<small>{d.key === KETTLE.id && kettleAlarm ? `Arcing · ${d.label}` : d.label}</small>
									</span>
									<span className="windicon">
										<I n={d.icon} />
									</span>
								</button>
							))}
						</div>
					</div>
					<div className="windcaption">
						<span>Strands follow live power. The kettle runs on the DG and is not in the total above.</span>
						<button aria-pressed={paused} onClick={() => setPaused(p => !p)}>
							<I n={paused ? "play" : "pause"} />
							<span>{paused ? "Play motion" : "Pause motion"}</span>
						</button>
					</div>
				</>
			) : (
				<div className="empty">
					<strong>Waiting for the energy meter.</strong>Equipment states stay unknown until the first reading arrives.
				</div>
			)}
		</section>
	);
}
