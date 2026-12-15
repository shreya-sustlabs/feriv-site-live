import { BATTERY_AUX, PHASES } from "../config";
import type { AuxPayload, EltagPayload, MeteringPayload } from "../mqtt/useMeterFeed";

export interface Channel {
	id: string;
	name: string;
	icon: string;
	phase: string;
	/** Contactor that feeds it, when Feriv can cut its supply. */
	contactor: number | null;
	/** Watts now; undefined until data arrives. */
	w?: number;
	current?: number;
	kvar?: number;
	kwh?: number;
}

/** Every meter channel, then whatever the meter sees that no channel covers. */
export function buildChannels(eltag?: EltagPayload, m?: MeteringPayload): Channel[] {
	const list: Channel[] = [];
	let sum = 0;
	for (const p of PHASES) {
		const rows = eltag?.eltag?.find(x => x.ph === p.ph)?.data;
		p.channels.forEach((name, i) => {
			const r = rows?.[i];
			const w = r ? Math.max(0, r[0]) : undefined;
			sum += w ?? 0;
			list.push({
				id: `${p.key}${i + 1}`,
				name,
				icon: p.icons[i] ?? "plug",
				phase: `${p.name}${i + 1} · ${p.name} phase`,
				contactor: p.contactors[i] ?? null,
				w,
				kvar: r?.[1],
				kwh: r?.[2],
				current: r?.[4],
			});
		});
	}
	list.push({
		id: "other",
		name: "Not on a channel",
		icon: "plug",
		phase: "Meter total minus every channel",
		contactor: null,
		w: m && eltag ? Math.max(0, m.a - sum) : undefined,
	});
	return list;
}

export type SourceId = "grid" | "battery" | "dg";

/** Battery when its aux input reads 1; otherwise the grid. DG has no input yet. */
export function activeSource(aux: AuxPayload | undefined): SourceId {
	return Number(aux?.[BATTERY_AUX]) === 1 ? "battery" : "grid";
}
