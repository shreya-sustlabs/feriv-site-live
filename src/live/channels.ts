import { BATTERY_AUX, KETTLE, PHASES } from "../config";
import type { AuxPayload, EltagPayload, MeteringPayload } from "../mqtt/useMeterFeed";

export interface Channel {
	id: string;
	name: string;
	icon: string;
	phase: string;
	/** Contactor that feeds it, when Feriv can cut its supply. */
	contactor: number | null;
	/** Fixed source, for a load on its own meter (the kettle on DG); otherwise the main supply. */
	source?: SourceId;
	/** Watts now; undefined until data arrives. */
	w?: number;
	current?: number;
	kvar?: number;
	kwh?: number;
}

/**
 * Every meter channel, the kettle (own meter, on DG), then whatever the main meter sees
 * that no channel covers. Pass `kettle` only while it is reporting.
 */
export function buildChannels(eltag?: EltagPayload, m?: MeteringPayload, kettle?: MeteringPayload): Channel[] {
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
		id: KETTLE.id,
		name: KETTLE.name,
		icon: KETTLE.icon,
		phase: `Meter ${KETTLE.meterId} · DG`,
		contactor: null,
		source: KETTLE.source,
		w: kettle && Math.max(0, kettle.a),
		kvar: kettle?.r as number | undefined,
		kwh: kettle?.e,
		current: kettle?.c,
	});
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

/** The main supply: battery when its aux input reads 1; otherwise the grid. */
export function activeSource(aux: AuxPayload | undefined): SourceId {
	return Number(aux?.[BATTERY_AUX]) === 1 ? "battery" : "grid";
}
