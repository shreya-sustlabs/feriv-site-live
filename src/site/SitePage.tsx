import { useState } from "react";
import { METER_ID, SITE, isDoorOpen } from "../config";
import { ago, fixed, power } from "../format";
import { I, useUi } from "../ui/kit";
import { AppliancesCard } from "./Appliances";
import { ControlsTab } from "./Controls";
import { PowerNowCard } from "./PowerNowCard";
import { DeepDive, SignalGrid, SignalsIntro } from "./Signals";
import { DOOR_SIGNAL, useSite } from "./SiteData";
import { ActivityFeed, KpiStrip, PhaseCard, type Tab } from "./OverviewParts";
const TABS: [Tab, string, string][] = [
	["overview", "Overview", "home"],
	["deepdive", "Deep dive · 4 signals", "chart"],
	["controls", "Controls", "settings"],
];

function SiteAlert() {
	const { loggerLive, logger, doorOpen, reading, now } = useSite();
	if (!loggerLive)
		return (
			<div className="sitealert11 offline" role="status">
				<span className="ic">
					<I n="wifioff" />
				</span>
				<div>
					<h2>Logger {SITE.loggerId} is not reporting</h2>
					<p>
						{logger.lastAt
							? `Last message ${ago(logger.lastAt, now)}. Readings below are the last values received.`
							: `Nothing received on ${SITE.loggerTopic} yet. States stay unknown until the first message arrives.`}
						{logger.error ? ` Broker: ${logger.error}` : ""}
					</p>
				</div>
			</div>
		);
	if (doorOpen) {
		const series = logger.series[DOOR_SIGNAL] ?? [];
		let since = reading(DOOR_SIGNAL)?.t;
		for (let i = series.length - 1; i >= 0 && series[i].v != null && isDoorOpen(series[i].v!); i--) since = series[i].t;
		return (
			<div className="sitealert11 high" role="alert">
				<span className="ic">
					<I n="alert" />
				</span>
				<div>
					<h2>Review · Main DB door is open</h2>
					<p>Door Open Sensor reads open, {ago(since, now).replace(" ago", "")}. Check it is meant to be open.</p>
				</div>
			</div>
		);
	}
	return null;
}

function SiteGlance({ go }: { go: (t: Tab) => void }) {
	const { loggerLive, logger, meterLive, meter, source, totalW, doorOpen, now } = useSite();
	const m = meter.metering?.data;
	const title = !loggerLive
		? "The PLC logger is not reporting."
		: doorOpen
			? "The Main DB door is open."
			: "A calm view of the site.";
	const text = !loggerLive
		? "Door, temperature, level and pressure stay at their last values until the logger reconnects."
		: doorOpen
			? "Everything else reads normally. Confirm the door is meant to be open."
			: "Door closed and every PLC input reporting. No limits are configured yet, so readings are shown without judgement.";
	return (
		<section className="card sitequick">
			<span className="v6tag">ACMS monitoring</span>
			<h2 style={{ marginTop: 13 }}>{title}</h2>
			<p style={{ marginTop: 10 }}>{text}</p>
			<div className="kv">
				<span>PLC logger {SITE.loggerId}</span>
				<b>{loggerLive ? `Reporting · ${ago(logger.lastAt, now)}` : logger.lastAt ? "Not reporting" : "No data yet"}</b>
			</div>
			<div className="kv">
				<span>Office meter {METER_ID}</span>
				<b>{meterLive ? `Reporting · ${power(totalW)}` : meter.status === "connected" ? "Waiting for data" : meter.status}</b>
			</div>
			<div className="kv">
				<span>Power source</span>
				<b>{source === "battery" ? "Battery (aux1 = 1)" : "Grid"}</b>
			</div>
			<div className="kv">
				<span>Voltage · power factor</span>
				<b>
					{fixed(m?.v, 1)} V · {fixed(m?.pf, 2)}
				</b>
			</div>
			<div className="kv">
				<span>Responsible owner</span>
				<b>{SITE.owner}</b>
			</div>
			<div className="siteactions">
				<button className="btn sm" onClick={() => go("deepdive")}>
					Deep dive
				</button>
				<button className="btn sm" onClick={() => go("controls")}>
					Controls
				</button>
			</div>
		</section>
	);
}

function Overview({ go }: { go: (t: Tab, focus?: string) => void }) {
	const { toast } = useUi();
	return (
		<div className="stagger15">
			<KpiStrip go={go} />
			<div className="v6grid" style={{ marginBottom: 20 }}>
				<PowerNowCard />
				<SiteGlance go={go} />
			</div>
			<div className="v6grid" style={{ marginBottom: 20 }}>
				<PhaseCard />
				<ActivityFeed />
			</div>
			<AppliancesCard />
			<div className="storefootnote">
				<span>Live MQTT data · Off is different from unknown · Contactors 5–7 can be switched from Controls.</span>
				<button onClick={() => toast(`Meter ${METER_ID} on the EMC broker · logger ${SITE.loggerId} on the staging broker`)}>
					Panel & monitoring details <I n="arrow" />
				</button>
			</div>
			<SignalsIntro
				action={
					<button className="btn" onClick={() => go("deepdive")}>
						Open deep dive <I n="arrow" />
					</button>
				}
			/>
			<SignalGrid onOpen={id => go("deepdive", id)} />
		</div>
	);
}

export function SitePage({ onBack }: { onBack: () => void }) {
	const [tab, setTab] = useState<Tab>("overview");
	const [focus, setFocus] = useState<string | null>(null);
	const go = (t: Tab, f?: string) => {
		setTab(t);
		setFocus(f ?? null);
		if (!f) scrollTo({ top: 0, behavior: "smooth" });
	};
	return (
		<div className="view-enter">
			<button className="back" onClick={onBack}>
				<I n="back" />
				Sites
			</button>
			<div className="pagehead">
				<div>
					<div className="eyebrow">Site {SITE.siteId} · Logger {SITE.loggerId}</div>
					<h1 className="h1">{SITE.siteName}</h1>
					<div className="sitekind">
						<I n="pump" />
						{SITE.kind} · Live telemetry
					</div>
					<div className="metadata-strip">
						<span>4 PLC signals</span>
						<span>Meter {METER_ID} · 11 channels</span>
						<span>Owner: {SITE.owner}</span>
					</div>
				</div>
				<div className="siteactions">
					<button className="btn sm" onClick={() => go("controls")}>
						<I n="settings" />
						Controls
					</button>
				</div>
			</div>
			<SiteAlert />
			<div className="pstrip13">
				<I n="shield" />
				<span>
					<b>ACMS testing</b> profile · Power & energy, Fire & water inputs, Controls
				</span>
			</div>
			<div className="v6tabs tabs15" role="tablist">
				{TABS.map(([k, label, icon]) => (
					<button key={k} role="tab" aria-pressed={tab === k} aria-selected={tab === k} onClick={() => go(k)}>
						<I n={icon} />
						{label}
					</button>
				))}
			</div>
			<div key={tab} className="view-enter">
				{tab === "overview" ? <Overview go={go} /> : tab === "deepdive" ? <DeepDive focus={focus} /> : <ControlsTab />}
			</div>
		</div>
	);
}
