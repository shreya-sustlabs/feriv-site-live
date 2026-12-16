import { useEffect, useId, useRef, useState } from "react";
import { istTime } from "../format";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Eases a number towards its new value over `ms`, so live readings glide instead of jump. */
export function useTween(target: number | null | undefined, ms = 700): number | null {
	const [shown, setShown] = useState<number | null>(target ?? null);
	const from = useRef<number | null>(target ?? null);
	useEffect(() => {
		if (target == null || !Number.isFinite(target)) {
			setShown(null);
			from.current = null;
			return;
		}
		const start = from.current;
		if (start == null || reduced()) {
			setShown(target);
			from.current = target;
			return;
		}
		let raf = 0;
		const t0 = performance.now();
		const step = (t: number) => {
			const k = Math.min(1, (t - t0) / ms),
				e = 1 - Math.pow(1 - k, 3);
			const v = start + (target - start) * e;
			from.current = v;
			setShown(v);
			if (k < 1) raf = requestAnimationFrame(step);
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	}, [target, ms]);
	return shown;
}

/** True for a moment after `key` changes: used to flash a card when a reading lands. */
export function useFlash(key: unknown, ms = 900) {
	const [on, setOn] = useState(false);
	const first = useRef(true);
	useEffect(() => {
		if (first.current) {
			first.current = false;
			return;
		}
		setOn(true);
		const id = setTimeout(() => setOn(false), ms);
		return () => clearTimeout(id);
	}, [key, ms]);
	return on;
}

/** Small area sparkline ("spark" in the prototype CSS). */
export function Sparkline({ values, width = 110, height = 32, color = "var(--accent)" }: { values: number[]; width?: number; height?: number; color?: string }) {
	const gid = useId();
	const v = values.filter(Number.isFinite);
	if (v.length < 2)
		return (
			<svg className="spark" viewBox={`0 0 ${width} ${height}`} style={{ width, height }} aria-hidden="true">
				<line x1="0" x2={width} y1={height - 2} y2={height - 2} stroke="var(--line)" strokeDasharray="2 4" />
			</svg>
		);
	const mn = Math.min(...v),
		mx = Math.max(...v),
		r = mx - mn || 1;
	const pts = v.map((x, i) => [(i / (v.length - 1)) * (width - 2) + 1, height - 3 - ((x - mn) / r) * (height - 8)]);
	const d = "M" + pts.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L");
	return (
		<svg className="spark15" viewBox={`0 0 ${width} ${height}`} style={{ width, height }} aria-hidden="true">
			<defs>
				<linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
					<stop offset="0" stopColor={color} stopOpacity=".28" />
					<stop offset="1" stopColor={color} stopOpacity="0" />
				</linearGradient>
			</defs>
			<path d={`${d} L${width - 1} ${height} L1 ${height}Z`} fill={`url(#${gid})`} stroke="none" />
			<path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
			<circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={2.6} fill={color} />
		</svg>
	);
}

/** 240° dial with an easing needle. */
export function RadialGauge({
	value,
	min,
	max,
	unit,
	decimals = 1,
	color = "var(--accent)",
}: {
	value: number | null;
	min: number;
	max: number;
	unit: string;
	decimals?: number;
	color?: string;
}) {
	const v = useTween(value);
	const R = 52,
		cx = 70,
		cy = 66,
		sweep = 240,
		start = 150;
	const frac = v == null ? 0 : Math.max(0, Math.min(1, (v - min) / (max - min)));
	const pt = (deg: number, r = R) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
	const arc = (a0: number, a1: number) => {
		const [x0, y0] = pt(a0),
			[x1, y1] = pt(a1);
		return `M${x0} ${y0} A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
	};
	const angle = start + sweep * frac;
	const [nx, ny] = pt(angle, R - 22);
	const ticks = Array.from({ length: 9 }, (_, i) => start + (sweep * i) / 8);
	return (
		<svg className="gauge15" viewBox="0 0 140 126" role="img" aria-label={`${v == null ? "No reading" : v.toFixed(decimals) + " " + unit}`}>
			<path d={arc(start, start + sweep)} className="gauge15-track" />
			{v != null && frac > 0.002 && <path d={arc(start, angle)} stroke={color} className="gauge15-fill" />}
			{ticks.map(t => {
				const [a, b] = pt(t, R + 7),
					[c, d] = pt(t, R + 11);
				return <line key={t} x1={a} y1={b} x2={c} y2={d} className="gauge15-tick" />;
			})}
			{v != null && (
				<>
					<line x1={cx} y1={cy} x2={nx} y2={ny} className="gauge15-needle" />
					<circle cx={cx} cy={cy} r={4.5} className="gauge15-hub" />
				</>
			)}
			<text x={cx} y={cy + 40} textAnchor="middle" className="gauge15-val">
				{v == null ? "—" : v.toFixed(decimals)}
				<tspan className="gauge15-unit"> {unit}</tspan>
			</text>
			<text x={pt(start, R + 4)[0] + 4} y={110} textAnchor="middle" className="gauge15-lim">
				{min}
			</text>
			<text x={pt(start + sweep, R + 4)[0] - 4} y={110} textAnchor="middle" className="gauge15-lim">
				{max}
			</text>
		</svg>
	);
}

export interface TPoint {
	t: number;
	v: number | null;
}

/**
 * Interactive time chart: area fill, hover / focus crosshair with the exact
 * reading, and optional step mode for 0/1 signals.
 */
export function TimeChart({
	points,
	unit,
	step,
	label,
	color = "var(--accent)",
	height = 190,
	fmt,
}: {
	points: TPoint[];
	unit: string;
	step?: boolean;
	label?: (v: number) => string;
	color?: string;
	height?: number;
	fmt?: (v: number) => string;
}) {
	const gid = useId();
	const [hover, setHover] = useState<number | null>(null);
	const ref = useRef<SVGSVGElement>(null);
	const W = 900,
		H = height,
		l = 54,
		r = 18,
		top = 16,
		b = 28,
		iw = W - l - r,
		ih = H - top - b;
	const pts = points.filter(p => p.v != null) as { t: number; v: number }[];
	if (pts.length < 2)
		return (
			<div className="empty" style={{ padding: "30px 10px" }}>
				<strong>{pts.length ? "One reading so far." : "No readings in this window."}</strong>The trend draws as readings arrive.
			</div>
		);
	const t0 = pts[0].t,
		t1 = Math.max(pts.at(-1)!.t, t0 + 1);
	let lo = step ? 0 : Math.min(...pts.map(p => p.v)),
		hi = step ? 1 : Math.max(...pts.map(p => p.v));
	if (!step) {
		const pad = (hi - lo || Math.abs(hi) || 1) * 0.18;
		lo -= pad;
		hi += pad;
	}
	const decimals = Math.min(4, Math.max(1, Math.ceil(-Math.log10(Math.max((hi - lo) / 2, 1e-6))) + 1));
	const show = fmt ?? ((v: number) => v.toFixed(decimals));
	const X = (t: number) => l + ((t - t0) / (t1 - t0)) * iw,
		Y = (v: number) => top + ih - ((v - lo) / (hi - lo)) * ih;
	let d = "";
	pts.forEach((p, i) => {
		if (i === 0) d += `M${X(p.t)} ${Y(p.v)}`;
		else d += step ? ` H${X(p.t)} V${Y(p.v)}` : ` L${X(p.t)} ${Y(p.v)}`;
	});
	const area = `${d} L${X(pts.at(-1)!.t)} ${top + ih} L${X(t0)} ${top + ih}Z`;
	const ticks = step ? [0, 1] : [lo, (lo + hi) / 2, hi];
	const hp = hover != null ? pts[hover] : null;

	const pick = (clientX: number) => {
		const svg = ref.current;
		if (!svg) return;
		const box = svg.getBoundingClientRect();
		const x = ((clientX - box.left) / box.width) * W;
		const t = t0 + ((x - l) / iw) * (t1 - t0);
		let best = 0;
		for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].t - t) < Math.abs(pts[best].t - t)) best = i;
		setHover(best);
	};

	return (
		<div className="tchart15">
			<svg
				ref={ref}
				className="chartsvg"
				viewBox={`0 0 ${W} ${H}`}
				role="img"
				aria-label={`Live ${unit} trend`}
				tabIndex={0}
				onPointerMove={e => pick(e.clientX)}
				onPointerLeave={() => setHover(null)}
				onKeyDown={e => {
					if (e.key === "ArrowLeft") setHover(h => Math.max(0, (h ?? pts.length) - 1));
					if (e.key === "ArrowRight") setHover(h => Math.min(pts.length - 1, (h ?? -1) + 1));
					if (e.key === "Escape") setHover(null);
				}}
				onBlur={() => setHover(null)}
			>
				<defs>
					<linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
						<stop offset="0" stopColor={color} stopOpacity=".22" />
						<stop offset="1" stopColor={color} stopOpacity="0" />
					</linearGradient>
				</defs>
				{ticks.map(v => (
					<g key={v}>
						<line className="gridline" x1={l} x2={W - r} y1={Y(v)} y2={Y(v)} />
						<text x={l - 8} y={Y(v) + 3} textAnchor="end">
							{label ? label(v) : show(v)}
						</text>
					</g>
				))}
				<path d={area} fill={`url(#${gid})`} stroke="none" />
				<path d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
				<circle cx={X(pts.at(-1)!.t)} cy={Y(pts.at(-1)!.v)} r={4.5} fill={color} className="tchart15-live" />
				{hp && (
					<g pointerEvents="none">
						<line x1={X(hp.t)} x2={X(hp.t)} y1={top} y2={top + ih} stroke="var(--ink)" strokeDasharray="3 4" opacity=".45" />
						<circle cx={X(hp.t)} cy={Y(hp.v)} r={5.5} fill="var(--surface)" stroke={color} strokeWidth={2.5} />
					</g>
				)}
				<text x={l} y={H - 8}>
					{istTime(t0)}
				</text>
				<text x={W - r} y={H - 8} textAnchor="end">
					{istTime(t1)} IST
				</text>
			</svg>
			{hp && (
				<div className="tchart15-tip" style={{ left: `${(X(hp.t) / W) * 100}%` }}>
					<b>{label ? label(hp.v) : `${show(hp.v)} ${unit}`}</b>
					<small>{istTime(hp.t)} IST</small>
				</div>
			)}
		</div>
	);
}
