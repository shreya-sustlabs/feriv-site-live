import { useEffect, useState, type ReactNode } from "react";
import { istHm } from "../format";
import type { ConnStatus } from "../mqtt/useLoggerFeed";
import { AlertToasts } from "../site/AlertToasts";
import { useSite } from "../site/SiteData";
import { I } from "./kit";

type Theme = "auto" | "light" | "dark";
const THEME_KEY = "feriv-site-live.theme";

function useTheme() {
	const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME_KEY) as Theme) || "auto");
	useEffect(() => {
		document.documentElement.dataset.theme = theme;
		localStorage.setItem(THEME_KEY, theme);
	}, [theme]);
	const cycle = () => setTheme(t => (t === "auto" ? "light" : t === "light" ? "dark" : "auto"));
	return { theme, cycle };
}

const CONN: Record<ConnStatus, string> = {
	connecting: "Connecting",
	connected: "Live",
	reconnecting: "Reconnecting",
	offline: "Offline",
};

function Conn({ label, status, live }: { label: string; status: ConnStatus; live: boolean }) {
	const ok = status === "connected" && live;
	return (
		<span className={`badge ${ok ? "b-ok" : status === "connected" ? "b-medium" : "b-neutral"}`} title={`${label}: ${CONN[status]}`}>
			<i className={`dot ${ok ? "d-ok" : "d-medium"}`} />
			{label} · {status === "connected" ? (live ? "Live" : "No data") : CONN[status]}
		</span>
	);
}

export function Shell({ email, onSignOut, onSites, onSite, children }: { email: string; onSignOut: () => void; onSites: () => void; onSite: () => void; children: ReactNode }) {
	const { now, logger, loggerLive, meter, meterLive } = useSite();
	const { theme, cycle } = useTheme();
	const initials = email.slice(0, 2).toUpperCase();

	return (
		<div className="shell">
			<AlertToasts onOpen={onSite} />
			<aside className="side" aria-label="Primary">
				<div className="brand brand14">
					<i className="flogo14" role="img" aria-label="Feriv" />
					<span className="ext14">ENTERPRISE</span>
				</div>
				<nav className="nav">
					<section className="nav-group10">
						<div className="nav-label10">
							<span>Operations</span>
						</div>
						<button className="navbtn" aria-current="page" onClick={onSites}>
							<I n="store" />
							<span className="lbl">Sites</span>
						</button>
					</section>
				</nav>
				<div className="sidefoot">
					<div className="me">
						<span className="avatar">{initials}</span>
						<div>
							<strong style={{ fontSize: 13, display: "block", maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis" }}>
								{email}
							</strong>
							<small>Administrator</small>
						</div>
					</div>
				</div>
			</aside>
			<div className="main">
				<header className="top">
					<div className="mbrand14">
						<i className="flogo14" role="img" aria-label="Feriv" />
						<span className="ext14">ENTERPRISE</span>
					</div>
					<div className="clock">
						<span className="livedot" aria-hidden="true" />
						<span className="lbl">Live ·</span>
						<span>{istHm(now)}</span>
						<span className="lbl">IST</span>
					</div>
					<div className="topright">
						<Conn label="Sensors" status={logger.status} live={loggerLive} />
						<Conn label="Meter" status={meter.status} live={meterLive} />
						<button className="iconbtn" onClick={cycle} aria-label={`Theme: ${theme}. Change theme`} title={`Theme: ${theme}`}>
							<I n={theme === "dark" ? "moon" : theme === "light" ? "sun" : "auto"} />
						</button>
						<button className="btn sm" onClick={onSignOut}>
							Sign out
						</button>
					</div>
				</header>
				<main className="content" id="app" tabIndex={-1}>
					{children}
				</main>
			</div>
		</div>
	);
}
