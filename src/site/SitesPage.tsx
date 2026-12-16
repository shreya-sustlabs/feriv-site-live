import { SITE } from "../config";
import { kw } from "../format";
import { alertTitle } from "../live/alerts";
import { I } from "../ui/kit";
import { useSite } from "./SiteData";

/** The Sites list ("simpleStoresView" in the prototype). One site for now. */
export function SitesPage({ onOpen }: { onOpen: () => void }) {
	const { totalW, channels, meterLive, loggerLive, doorOpen, logger, alerts } = useSite();
	const icons = channels.filter(c => c.contactor || c.icon === "ac").slice(0, 5);
	const line = alerts.length
		? `${alerts.map(alertTitle).join(", ")}. Check the panel now.`
		: !loggerLive
		? logger.lastAt
			? "Site sensors are not reporting. Readings are the last values received."
			: "Waiting for site sensors. Their states are unknown."
		: doorOpen
			? "Main DB door is open."
			: "All four sensors reporting. Main DB door closed.";
	return (
		<div className="view-enter">
			<div className="pagehead">
				<div>
					<div className="eyebrow">Your sites</div>
					<h1 className="h1">A clear view of every site.</h1>
					<p className="lede">Current power, recognisable equipment and the next thing to act on.</p>
				</div>
			</div>
			<div className="simplestorecards">
				<section className="card simplestorecard">
					<div className="cardtop">
						<div>
							<h2>{SITE.siteName}</h2>
							<div className="sitekind">
								<I n="pump" />
								{SITE.kind}
							</div>
						</div>
						{alerts.length ? (
							<span className="badge b-critical">
								<I n="alert" />
								{alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`}
							</span>
						) : !loggerLive ? (
							<span className="badge b-visibility">
								<I n="wifioff" />
								No visibility
							</span>
						) : doorOpen ? (
							<span className="badge b-medium">
								<I n="alert" />
								Review
							</span>
						) : (
							<span className="calmnormal">
								<I n="check" />
								No active faults
							</span>
						)}
					</div>
					<div className="storepower">
						{meterLive ? kw((totalW ?? 0) / 1000, 2) : "—"}
						<small>{meterLive ? " kW now" : " no data"}</small>
					</div>
					<div className="storeminiicons">
						{icons.map(c => (
							<span
								key={c.id}
								className={!meterLive ? "unknown" : (c.w ?? 0) < 1 ? "off" : ""}
								role="img"
								aria-label={c.name}
								title={c.name}
							>
								<I n={c.icon} />
							</span>
						))}
					</div>
					<p className="storeoneline">{line}</p>
					<button className="btn" onClick={onOpen}>
						Open site <I n="arrow" />
					</button>
				</section>
			</div>
		</div>
	);
}
