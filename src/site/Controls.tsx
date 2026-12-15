import { ASSETS, METER_ID, METER_TOPICS, PHASES, SITE, doorLabel } from "../config";
import { ago, istHm, power } from "../format";
import type { Channel } from "../live/channels";
import type { CommandLog } from "../live/useContactors";
import { I, useUi } from "../ui/kit";
import { ConfirmSwitch, channelState } from "./Appliances";
import { useSite } from "./SiteData";

const CONFIRM_MS = 30_000;

/** What the meter says after a command: a cut channel should drop to ~0 W. */
function readback(c: Channel, cmd: CommandLog | undefined, now: number) {
	if (!cmd || cmd.result !== "sent") return null;
	const age = now - cmd.at;
	if (cmd.value) return `Restored ${ago(cmd.at, now)} · draws only when in use`;
	if ((c.w ?? 0) <= 5) return `Confirmed · channel at ${power(c.w ?? 0)}`;
	return age < CONFIRM_MS ? "Sent · waiting for readback…" : `Not confirmed · still drawing ${power(c.w)}`;
}

function Row({ c }: { c: Channel }) {
	const { meterLive, contactors, now } = useSite();
	const { openSheet } = useUi();
	const supplyOn = c.contactor ? contactors.on[c.contactor - 1] : true;
	const st = channelState(c, meterLive, supplyOn);
	const cmd = c.contactor ? contactors.log.find(l => l.contactor === c.contactor) : undefined;
	const rb = readback(c, cmd, now);
	const busy = c.contactor ? contactors.pending[c.contactor] !== undefined : false;
	return (
		<tr>
			<td>
				<b>{c.name}</b>
				<small>{st === "unknown" ? "No current reading" : `${power(c.w)} now`}</small>
			</td>
			<td>
				{c.contactor ? `Contactor ${c.contactor}` : "—"}
				<small>{c.contactor ? `${c.phase} · cuts supply at the channel` : `${c.phase} · no contactor fitted`}</small>
			</td>
			<td>
				{!meterLive ? (
					<span className="state13 unk">Unknown</span>
				) : c.contactor ? (
					<span className={`state13 ${supplyOn ? "on" : "off"}`}>{supplyOn ? "Supply on" : "Supply cut"}</span>
				) : (
					<span className={`state13 ${st === "on" ? "on" : "off"}`}>{st === "on" ? "Running" : "Idle"}</span>
				)}
				<small className={rb?.startsWith("Confirmed") ? "oktext13" : rb?.startsWith("Not confirmed") ? "warntext13" : ""}>
					{rb?.startsWith("Sent") && <span className="spin" style={{ width: 10, height: 10, marginRight: 6, verticalAlign: -1 }} />}
					{rb ?? (c.contactor ? "No command this session" : "Metered")}
				</small>
			</td>
			<td>{c.contactor ? "Manual" : <span className="small">Not switchable</span>}</td>
			<td className="acts13">
				{c.contactor ? (
					<span className="swrow15">
						<span className="small">{busy ? "Sending…" : supplyOn ? "On" : "Off"}</span>
						<button
							className={`x14switch${busy ? " busy15" : ""}`}
							role="switch"
							aria-checked={busy ? contactors.pending[c.contactor] : supplyOn}
							aria-label={`Supply to ${c.name}. Review before switching.`}
							disabled={!meterLive || busy}
							onClick={() => openSheet(<ConfirmSwitch id={c.id} to={!supplyOn} />)}
						/>
					</span>
				) : (
					<span className="small">
						<I n="eye" /> Metering only
					</span>
				)}
			</td>
		</tr>
	);
}

export function ControlsTab() {
	const { channels, meterLive, meter, contactors, reading, now } = useSite();
	return (
		<>
			{!meterLive && (
				<div className="controlwarning">
					Controls are unavailable until meter {METER_ID} reports. Contactors keep their last position.
					{meter.error ? ` Broker: ${meter.error}` : ""}
				</div>
			)}
			<section className="card v6panel">
				<div className="v6head">
					<div>
						<h2>Relays and contactors at {SITE.siteName}</h2>
						<p>
							Three contactors are fitted on meter {METER_ID}. Every command is reviewed first, sent to {METER_TOPICS.control}
							, and checked against the channel's power.
						</p>
					</div>
					<span className="v6tag">Admin · manual control</span>
				</div>
				<div className="polstrip13">
					<I n="shield" />
					<span>
						No automation policies run here. Each command sets all 40 contactor bits, so the app sends the full current
						state; unfitted bits are always sent as 0.
					</span>
				</div>
				{PHASES.map(p => (
					<div key={p.key}>
						<h3 className="zone13">{p.name} phase</h3>
						<div className="tblwrap11">
							<table className="tbl11 ctl13">
								<thead>
									<tr>
										<th>Load</th>
										<th>Relay</th>
										<th>State</th>
										<th>Controlled by</th>
										<th />
									</tr>
								</thead>
								<tbody>
									{channels
										.filter(c => c.id.startsWith(p.key))
										.map(c => (
											<Row key={c.id} c={c} />
										))}
								</tbody>
							</table>
						</div>
					</div>
				))}
			</section>

			<div className="v6grid mt">
				<section className="card v6panel">
					<div className="v6head">
						<div>
							<h2>PLC inputs · read only</h2>
							<p>Logger {SITE.loggerId} reports these. They are monitored, never switched.</p>
						</div>
					</div>
					<div className="tblwrap11">
						<table className="tbl11">
							<tbody>
								{ASSETS.map(a => {
									const r = reading(a.signal.signalId);
									return (
										<tr key={a.assetId}>
											<td>
												<b>{a.assetName}</b>
												<small>
													{a.signal.signalId} · {a.plc}
												</small>
											</td>
											<td>
												{r == null
													? "—"
													: r.v == null
														? "No value"
														: a.signal.kind === "door"
															? doorLabel(r.v)
															: `${r.v} ${a.signal.unit}`}
												<small>{r ? ago(r.t, now) : "Not received"}</small>
											</td>
											<td className="acts13">
												<span className="small">
													<I n="lock" /> Monitoring only
												</span>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				</section>
				<section className="card v6panel">
					<div className="v6head">
						<div>
							<h2>Command log</h2>
							<p>Commands sent from this browser this session.</p>
						</div>
					</div>
					<ul className="x14log">
						{contactors.log.length ? (
							contactors.log.map(l => (
								<li key={l.at}>
									<time>{istHm(l.at)}</time>
									<div>
										{l.load} {l.value ? "on" : "off"} · contactor {l.contactor}
										<small>
											{l.result === "sent" ? `Sent [${l.payload.join(",")}]` : `Failed: ${l.error}`} · {l.by}
										</small>
									</div>
								</li>
							))
						) : (
							<li>
								<time>—</time>
								<div>
									No commands yet this session
									<small>Each command is logged with who sent it and the exact payload.</small>
								</div>
							</li>
						)}
					</ul>
				</section>
			</div>
		</>
	);
}
