import { useState } from "react";
import { FITTED_CONTACTORS, KETTLE, SITE } from "../config";
import { fixed, power } from "../format";
import type { Channel } from "../live/channels";
import { I, useUi } from "../ui/kit";
import { useSite } from "./SiteData";

const RUNNING_W = 1;

export function channelState(c: Channel, live: boolean, supplyOn: boolean) {
	if (!supplyOn) return "cut" as const;
	// A load on its own meter doesn't depend on the main meter; its `w` is unset when it stops reporting.
	if ((!live && !c.source) || c.w === undefined) return "unknown" as const;
	return c.w >= RUNNING_W ? ("on" as const) : ("off" as const);
}

function ApplianceCard({ c, max }: { c: Channel; max: number }) {
	const { meterLive, contactors, kettleAlarm } = useSite();
	const { openSheet } = useUi();
	const supplyOn = c.contactor ? contactors.on[c.contactor - 1] : true;
	const st = channelState(c, meterLive, supplyOn);
	const alarm = c.id === KETTLE.id && kettleAlarm;
	const value = st === "unknown" ? "No current reading" : st === "cut" ? "Supply cut" : st === "off" ? "0 W" : power(c.w);
	return (
		<button
			className={`appliance ${st === "off" || st === "cut" ? "off" : ""} ${st === "unknown" ? "unknown" : ""} ${alarm ? "alarm15" : ""}`}
			aria-label={`${c.name}: ${st}${alarm ? ", arcing alert" : ""}`}
			onClick={() => openSheet(<ApplianceSheet id={c.id} />)}
		>
			<span className="appicon">
				<I n={c.icon} />
			</span>
			{c.contactor && <span className="appmanaged">Switchable</span>}
			{c.source === "dg" && <span className="appmanaged">On DG</span>}
			<span className="appname">{c.name}</span>
			<span className="appvalue">{value}</span>
			<span className="appbar15" aria-hidden="true">
				<i style={{ width: `${st === "on" ? Math.max(4, ((c.w ?? 0) / max) * 100) : 0}%` }} />
			</span>
			<span className={`appstate${st === "on" ? " live15" : ""}`}>
				{alarm ? "Arcing" : st === "unknown" ? "Unknown" : st === "cut" ? "Supply cut" : st === "off" ? "Off" : "Running"}
			</span>
		</button>
	);
}

export function AppliancesCard() {
	const { channels, meterLive } = useSite();
	const [filter, setFilter] = useState<"All" | "Running" | "Off">("All");
	const [sort, setSort] = useState<"power" | "wiring">("power");
	const max = Math.max(1, ...channels.map(c => c.w ?? 0));
	const running = channels.filter(c => (c.w ?? 0) >= RUNNING_W).length;
	const shown = channels.filter(
		c =>
			!meterLive ||
			filter === "All" ||
			(filter === "Running" ? (c.w ?? 0) >= RUNNING_W : (c.w ?? 0) < RUNNING_W),
	);
	if (sort === "power" && meterLive) shown.sort((a, b) => (b.w ?? 0) - (a.w ?? 0));
	return (
		<section className="card">
			<div className="appliancehead">
				<div>
					<h2 className="h2">Your appliances</h2>
					<p className="sub">Select an icon for details and its supply switch.</p>
				</div>
				<div className="seg" role="group" aria-label="Sort appliances">
					<button aria-pressed={sort === "power"} onClick={() => setSort("power")}>
						Highest power
					</button>
					<button aria-pressed={sort === "wiring"} onClick={() => setSort("wiring")}>
						By phase
					</button>
				</div>
			</div>
			<div className="appliancefilters" aria-label="Appliance state filter">
				{(["All", "Running", "Off"] as const).map(f => (
					<button
						key={f}
						aria-pressed={meterLive ? filter === f : f === "All"}
						disabled={!meterLive && f !== "All"}
						onClick={() => setFilter(f)}
					>
						{f}
						{meterLive && <b className="count15">{f === "All" ? channels.length : f === "Running" ? running : channels.length - running}</b>}
					</button>
				))}
			</div>
			<div className="appliancegrid">
				{shown.map(c => (
					<ApplianceCard key={c.id} c={c} max={max} />
				))}
				{!shown.length && <div className="empty">No appliances in this view.</div>}
			</div>
		</section>
	);
}

/** Appliance detail sheet ("showAppliance" in the prototype). */
export function ApplianceSheet({ id }: { id: string }) {
	const { channels, meterLive, contactors, source } = useSite();
	const { openSheet, closeSheet } = useUi();
	const c = channels.find(x => x.id === id);
	if (!c) return null;
	const supplyOn = c.contactor ? contactors.on[c.contactor - 1] : true;
	const st = channelState(c, meterLive, supplyOn);
	return (
		<>
			<div className="sh">
				<span className="small">
					{SITE.siteName} · {c.phase}
				</span>
				<div className="appliancehero">
					<span className={`appicon ${st === "off" || st === "cut" ? "off" : ""}`}>
						<I n={c.icon} />
					</span>
					<div>
						<h2 className="h2">{c.name}</h2>
						<p className="sub" style={{ marginTop: 7 }}>
							{st === "unknown"
								? "State unknown"
								: st === "cut"
									? "Supply cut at its contactor"
									: st === "on"
										? `Running now · from ${(c.source ?? source) === "dg" ? "DG" : (c.source ?? source)}`
										: "Off now"}
						</p>
					</div>
				</div>
			</div>
			<div className="sb">
				<div className="appdetailstats">
					<div>
						<small>Power right now</small>
						<b>{st === "unknown" ? "—" : st === "cut" ? "0 W" : power(c.w)}</b>
					</div>
					<div>
						<small>Meter reading</small>
						<b>
							{fixed(c.kwh, 1)} <span className="small">kWh</span>
						</b>
					</div>
					<div>
						<small>Current</small>
						<b>
							{fixed(c.current, 2)} <span className="small">A</span>
						</b>
					</div>
					<div>
						<small>Reactive power</small>
						<b>
							{c.kvar == null ? "—" : Math.round(c.kvar)} <span className="small">VAr</span>
						</b>
					</div>
				</div>
				<p className="appactioninfo">
					{c.contactor
						? "Feriv can cut or restore this channel's supply at its contactor. Use the appliance's own switch for everyday use."
						: c.id === KETTLE.id
							? `Fed from the DG and measured by its own meter (${KETTLE.meterId}), so it is not part of the main meter's total. It is metered only.`
							: c.id === "other"
							? "Loads the meter sees that are not wired to a channel. Meter total minus every channel."
							: "No contactor is fitted on this channel. It is metered only."}
				</p>
			</div>
			<div className="sf">
				<button className="btn" onClick={closeSheet}>
					Done
				</button>
				{c.contactor && meterLive && (
					<button className="btn primary" onClick={() => openSheet(<ConfirmSwitch id={c.id} to={!supplyOn} />)}>
						Review turn {supplyOn ? "off" : "on"}
					</button>
				)}
			</div>
		</>
	);
}

/** Review before a contactor command ("confirmHTML" in the prototype). */
export function ConfirmSwitch({ id, to }: { id: string; to: boolean }) {
	const { channels, contactors } = useSite();
	const { closeSheet, toast } = useUi();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const c = channels.find(x => x.id === id);
	if (!c?.contactor) return null;
	const n = c.contactor;
	const others = channels.filter(x => x.contactor && x.contactor !== n && FITTED_CONTACTORS.includes(x.contactor)).map(x => x.name);

	const confirm = async () => {
		setBusy(true);
		setError(null);
		try {
			await contactors.setContactor(n, to, c.name);
			closeSheet();
			toast(`${c.name} ${to ? "on" : "off"} · command sent. Waiting for the meter to confirm.`);
		} catch (e) {
			console.error("Contactor command failed", e);
			setError("Check your connection and try again.");
			setBusy(false);
		}
	};

	return (
		<>
			<div className="sh">
				<span className={`risk ${to ? "low" : "med"}`}>{to ? "Restores supply" : "Needs review"}</span>
				<h2 className="h2" style={{ fontSize: 20, marginTop: 12 }}>
					Turn {to ? "on" : "off"} {c.name} · {SITE.siteName}
				</h2>
				<p className="sub" style={{ marginTop: 4 }}>
					1 change · {to ? "restores" : "cuts"} supply at its contactor
					{!to && c.w ? ` · drawing ${power(c.w)} now` : ""}
				</p>
			</div>
			<div className="sb">
				<div className="diff">
					<div>
						<span>
							{c.name}
							<br />
							<small>{c.phase}</small>
						</span>
						<span className="st">
							{to ? "Off" : "On"} <I n="arrow" /> {to ? "On" : "Off"}
						</span>
					</div>
				</div>
				<p className="excl">
					<b>Won’t change:</b> {others.join(" and ")} keep their current state. Every other load is metered only.
				</p>
				<p className="excl" style={{ marginTop: 6 }}>
					A command sent is not shown as done until the channel's power confirms it.
				</p>
				{error && (
					<p className="excl" style={{ color: "var(--red)", marginTop: 6 }}>
						Couldn't send: {error}
					</p>
				)}
			</div>
			<div className="sf">
				<button className="btn" onClick={closeSheet} disabled={busy}>
					Cancel
				</button>
				<button className="btn primary" onClick={confirm} disabled={busy} autoFocus>
					{busy ? "Sending…" : "Confirm"}
				</button>
			</div>
		</>
	);
}
