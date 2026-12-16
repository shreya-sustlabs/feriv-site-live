import { useState } from "react";
import { KETTLE, SITE, isDoorOpen } from "../config";
import { ago, fixed, power } from "../format";
import { alertTitle } from "../live/alerts";
import { I } from "../ui/kit";
import { AppliancesCard } from "./Appliances";
import { ControlsTab } from "./Controls";
import { PowerNowCard } from "./PowerNowCard";
import { DeepDive, SignalGrid, SignalsIntro } from "./Signals";
import { DOOR_SIGNAL, useSite } from "./SiteData";
import { ActivityFeed, KpiStrip, PhaseCard, type Tab } from "./OverviewParts";
const TABS: [Tab, string, string][] = [
	["overview", "Overview", "home"],
	["deepdive", "Deep dive", "chart"],
	["controls", "Controls", "settings"],
];

/** AR / SC / EL from the meter. Stays up for as long as the alert is active. */
function HazardAlerts() {
	const { alerts, now } = useSite();
	return alerts.map(a => (
		<div key={a.key} className="sitealert11">
			<span className="ic">
				<I n="alert" />
			</span>
			<div>
				<h2>Critical · {alertTitle(a)}</h2>
				<p>
					Check the panel now. Started {ago(a.since, now)}
					{a.value ? ` · ${a.value}` : ""} · Meter {KETTLE.meterId}
				</p>
			</div>
		</div>
	));
}

function SiteAlert() {
	const { loggerLive, logger, doorOpen, reading, now } = useSite();
	if (!loggerLive)
		return (
			<div className="sitealert11 offline" role="status">
				<span className="ic">
					<I n="wifioff" />
				</span>
				<div>
					<h2>Site sensors are not reporting</h2>
					<p>
						{logger.lastAt
							? `Last updated ${ago(logger.lastAt, now)}. Readings below are the last values received.`
							: "Nothing received yet. States stay unknown until the first reading arrives."}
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
					<p>Open for {ago(since, now).replace(" ago", "")}. Check it is meant to be open.</p>
				</div>
			</div>
		);
	}
	return null;
}

function SiteGlance({ go }: { go: (t: Tab) => void }) {
	const { alerts, loggerLive, logger, meterLive, meter, source, totalW, doorOpen, now } = useSite();
	const m = meter.metering?.data;
	const title = alerts.length
		? "Critical alert. Check the panel now."
		: !loggerLive
		? "Site sensors are not reporting."
		: doorOpen
			? "The Main DB door is open."
			: "A calm view of the site.";
	const text = alerts.length
		? `${alerts.map(alertTitle).join(", ")}.`
		: !loggerLive
		? "Door, temperature, level and pressure stay at their last values until the sensors reconnect."
		: doorOpen
			? "Everything else reads normally. Confirm the door is meant to be open."
			: "Door closed and every sensor reporting.";
	return (
		<section className="card sitequick">
			<span className="v6tag">ACMS monitoring</span>
			<h2 style={{ marginTop: 13 }}>{title}</h2>
			<p style={{ marginTop: 10 }}>{text}</p>
			<div className="kv">
				<span>Site sensors</span>
				<b>{loggerLive ? `Reporting · ${ago(logger.lastAt, now)}` : logger.lastAt ? "Not reporting" : "No data yet"}</b>
			</div>
			<div className="kv">
				<span>Energy meter</span>
				<b>{meterLive ? `Reporting · ${power(totalW)}` : meter.status === "connected" ? "Waiting for data" : "Not connected"}</b>
			</div>
			<div className="kv">
				<span>Power source</span>
				<b>{source === "battery" ? "Battery" : "Grid"}</b>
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
				<span>Live data · Off is different from unknown · Switchable loads are in Controls.</span>
				<button onClick={() => go("controls")}>
					Open controls <I n="arrow" />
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
					<div className="eyebrow">Site overview</div>
					<h1 className="h1">{SITE.siteName}</h1>
					<div className="sitekind">
						<I n="pump" />
						{SITE.kind} · Live telemetry
					</div>
					<div className="metadata-strip">
						<span>4 sensors</span>
						<span>12 metered loads</span>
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
			<HazardAlerts />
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
