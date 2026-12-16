/**
 * The one site this app shows. Hard-coded for now: the rows below are what was
 * inserted on stage (site 14, logger L6O26JT6). Load them from the backend
 * once a site/asset endpoint is wired in.
 */

/**
 * Door Open Sensor reading that means "open". The backend counts a change from
 * 1 to 0 as a door opening, so 0 = open. Flip this if the PLC input is wired
 * the other way round.
 */
export const DOOR_OPEN_VALUE = 0;
export const isDoorOpen = (v: number) => v === DOOR_OPEN_VALUE;
export const doorLabel = (v: number) => (isDoorOpen(v) ? "Open" : "Closed");

export const LOGGER_BROKER = import.meta.env.LOGGER_MQTT_URL || "wss://mqtt.staging.sustlabs.com:8084/mqtt";
export const METER_BROKER = import.meta.env.METER_MQTT_URL || "wss://emc.broker.sustlabs.com:8084/mqtt";

export type SignalKind = "door" | "temperature" | "level" | "pressure";

export interface SignalDef {
	signalId: string;
	signalName: string;
	kind: SignalKind;
	unit: string;
	/** Display range for gauges/tanks. Illustrative until site limits are configured. */
	min?: number;
	max?: number;
	/** Site review band, if configured. Not set on stage yet. */
	band?: [number, number];
}

export interface AssetDef {
	assetId: string;
	assetName: string;
	icon: string;
	signal: SignalDef;
}

export const SITE = {
	siteId: 14,
	siteName: "Office Testing",
	kind: "Main DB & pump room · ACMS testing",
	owner: "SustLabs office",
	loggerId: "L6O26JT6",
	loggerTopic: "logger/signals/L6O26JT6",
};

export const ASSETS: AssetDef[] = [
	{
		assetId: "AJVGM2CH",
		assetName: "Main DB Door",
		icon: "panel",
		signal: { signalId: "SB1PWC85", signalName: "Door Status", kind: "door", unit: "" },
	},
	{
		assetId: "AA00ZTHG",
		assetName: "Main DB Room Temperature",
		icon: "snow",
		signal: {
			signalId: "SN6ZM9N8",
			signalName: "Room Temperature",
			kind: "temperature",
			unit: "°C",
			min: 0,
			max: 60,
		},
	},
	{
		assetId: "AIOA7TJW",
		assetName: "Pump Water Level",
		icon: "tank",
		signal: { signalId: "SN9MWSF1", signalName: "Water Level", kind: "level", unit: "%", min: 0, max: 100 },
	},
	{
		assetId: "A6UOA9PM",
		assetName: "Pump Water Pressure",
		icon: "gauge",
		signal: {
			signalId: "SNWAR03Y",
			signalName: "Water Pressure",
			kind: "pressure",
			unit: "bar",
			min: 0,
			max: 10,
		},
	},
];

/* ── Office meter 13408 (from meter-live) ───────────────────────────── */

export const METER_ID = "13408";
export const METER_TOPICS = {
	metering: `raw/${METER_ID}`,
	appliance: `meter/eltagData/${METER_ID}`,
	aux: `auxData/${METER_ID}`,
	/** Contactor commands are published here, and read back to stay in sync. */
	control: `stmUpdateTopic/${METER_ID}`,
} as const;

/**
 * The kettle runs on the DG and has its own meter (as in meter-live). It is not part
 * of meter 13408's total. Alerts come from the same meter, on `alertTopic`.
 */
export const KETTLE = {
	meterId: "9752",
	id: "kettle",
	name: "Kettle",
	icon: "kettle",
	source: "dg",
	topic: "raw/9752",
	alertTopic: "test/event/9752",
	/** Alert codes that mark the kettle itself as critical (AR = arcing). */
	alarmCodes: ["AR"] as string[],
} as const;

/** aux1 = 1 → the main supply is battery; otherwise grid. The DG feeds only the kettle. */
export const BATTERY_AUX = "aux1";

export interface PhaseDef {
	ph: 1 | 2 | 3;
	key: "r" | "y" | "b";
	name: string;
	channels: string[];
	/** Icon per channel (names from the sprite). */
	icons: string[];
	/** Contactor number (1–40) per channel, or null when the channel has no switch. */
	contactors: (number | null)[];
}

/** Channel n of a phase is `data[n - 1]` in meter/eltagData. Same wiring as meter-live. */
export const PHASES: PhaseDef[] = [
	{
		ph: 1,
		key: "r",
		name: "R",
		channels: ["AC controller", "Research table", "AC Conditioner"],
		icons: ["panel", "plug", "ac"],
		contactors: [null, null, 5],
	},
	{
		ph: 2,
		key: "y",
		name: "Y",
		channels: ["Reception side table · wall clock", "Meeting room", "Firmware team", "Office light & fan"],
		icons: ["plug", "user", "server", "fan"],
		contactors: [null, null, null, 6],
	},
	{
		ph: 3,
		key: "b",
		name: "B",
		channels: ["Back side table", "Pump backside office", "Sales table", "Founders table"],
		icons: ["plug", "pump", "plug", "plug"],
		contactors: [null, 7, null, null],
	},
];

/** The contactors actually fitted; every other bit is sent as 0. */
export const FITTED_CONTACTORS: number[] = PHASES.flatMap(p => p.contactors).filter((n): n is number => n !== null);
