import { useEffect, useState } from "react";
import { clearSession, ensureFresh, loadSession, type Session } from "./auth/session";
import { SiteDataProvider } from "./site/SiteData";
import { SitePage } from "./site/SitePage";
import { SitesPage } from "./site/SitesPage";
import { Sprite, UiProvider } from "./ui/kit";
import { LoginPage } from "./ui/LoginPage";
import { Shell } from "./ui/Shell";
import { SITE } from "./config";

type Route = "sites" | "site";
const SITE_HASH = `#/sites/${SITE.siteId}`;
const readRoute = (): Route => (location.hash === SITE_HASH ? "site" : "sites");

export function App() {
	const [session, setSession] = useState<Session | null>(() => loadSession());
	const [route, setRoute] = useState<Route>(readRoute);

	useEffect(() => {
		const onHash = () => setRoute(readRoute());
		window.addEventListener("hashchange", onHash);
		return () => window.removeEventListener("hashchange", onHash);
	}, []);

	// Refresh an expired access token on load, and every 5 minutes after.
	useEffect(() => {
		if (!session) return;
		let cancelled = false;
		const check = async () => {
			const next = await ensureFresh(session);
			if (cancelled) return;
			if (!next) setSession(null);
			else if (next.accessToken !== session.accessToken) setSession(next);
		};
		check();
		const id = setInterval(check, 5 * 60_000);
		return () => {
			cancelled = true;
			clearInterval(id);
		};
	}, [session]);

	const signOut = () => {
		clearSession();
		setSession(null);
	};
	const navigate = (hash: string) => {
		if (location.hash === hash) setRoute(readRoute());
		else location.hash = hash;
	};

	// Sheets render inside UiProvider, so it sits inside SiteDataProvider:
	// appliance and confirm sheets read live site data.
	return (
		<>
			<Sprite />
			{!session ? (
				<LoginPage onSignedIn={setSession} />
			) : (
				<SiteDataProvider user={session.email}>
					<UiProvider>
						<Shell email={session.email} onSignOut={signOut} onSites={() => navigate("#/sites")} onSite={() => {
							navigate(SITE_HASH);
							scrollTo({ top: 0, behavior: "smooth" });
						}}>
							{route === "site" ? (
								<SitePage onBack={() => navigate("#/sites")} />
							) : (
								<SitesPage onOpen={() => navigate(SITE_HASH)} />
							)}
						</Shell>
					</UiProvider>
				</SiteDataProvider>
			)}
		</>
	);
}
