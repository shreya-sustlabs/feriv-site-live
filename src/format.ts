export const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** kW with the prototype's precision: one decimal under 100, none above. */
export const kw = (v: number | undefined | null, d = 1) =>
	v == null || !Number.isFinite(v) ? "—" : v.toFixed(v >= 100 ? 0 : d);

/** Watts as "640 W" under 1 kW, else "1.2 kW". */
export const power = (w: number | undefined | null) =>
	w == null || !Number.isFinite(w) ? "—" : w < 1000 ? `${Math.round(w)} W` : `${kw(w / 1000)} kW`;

export const fixed = (v: number | undefined | null, d: number) =>
	v == null || !Number.isFinite(v) ? "—" : v.toFixed(d);

const istFmt = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Asia/Kolkata",
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hour12: false,
});
const istDate = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Asia/Kolkata",
	weekday: "long",
	day: "numeric",
	month: "long",
});

export const istTime = (ms: number) => istFmt.format(new Date(ms));
export const istHm = (ms: number) => istFmt.format(new Date(ms)).slice(0, 5);
export const istDay = (ms: number) => istDate.format(new Date(ms));

export function ago(ms: number | undefined, now: number) {
	if (ms == null) return "never";
	const s = Math.max(0, Math.round((now - ms) / 1000));
	if (s < 60) return `${s} s ago`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.floor(m / 60);
	return `${h} h ${m % 60} min ago`;
}
