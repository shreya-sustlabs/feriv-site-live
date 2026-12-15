import { useEffect, useState } from "react";
import type { MeteringPayload } from "../mqtt/useMeterFeed";

const KEY = "feriv-site-live.today";

interface Baseline {
	date: string; // local YYYY-MM-DD
	e0: number; // meter kWh at the first reading seen that day
	at: number; // when that reading was taken, ms
}

const localDate = (ms: number) => {
	const d = new Date(ms);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * kWh used today, from the meter's cumulative `e`. The meter doesn't report
 * a midnight reading, so the first reading this browser sees each day is
 * kept as the baseline. If that was well after midnight, the label says
 * "Since <time>" instead of "Today so far", so the number isn't overstated.
 */
export function useTodayKwh(m: MeteringPayload | undefined) {
	const [base, setBase] = useState<Baseline | null>(() => {
		try {
			const b = JSON.parse(localStorage.getItem(KEY) ?? "null") as Baseline | null;
			return b && b.date === localDate(Date.now()) ? b : null;
		} catch {
			return null;
		}
	});

	const e = m?.e;
	useEffect(() => {
		if (typeof e !== "number") return;
		const now = Date.now(),
			date = localDate(now);
		if (base && base.date === date && e >= base.e0) return;
		const next = { date, e0: e, at: now };
		localStorage.setItem(KEY, JSON.stringify(next));
		setBase(next);
	}, [e, base]);

	if (!base || typeof e !== "number") return { label: "Today so far", kwh: undefined, note: undefined };
	const start = new Date(base.at);
	const minsIntoDay = start.getHours() * 60 + start.getMinutes();
	const label =
		minsIntoDay <= 5
			? "Today so far"
			: `Since ${start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
	return {
		label,
		kwh: e - base.e0,
		note: "Counted from the first meter reading this browser saw today.",
	};
}
