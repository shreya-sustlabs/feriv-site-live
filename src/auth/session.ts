/**
 * Sign-in against the same backend as feriv-enterprise: POST /api/auth/login
 * with { email, password } returns { success, data: { role, accessToken, … } }.
 * /api is proxied by Vite (see vite.config.ts), so these are same-origin calls.
 *
 * This app is for administrators only. The role check below only decides what
 * the UI shows. It is not a security boundary: the readings come straight from
 * the MQTT brokers, not from an authorised API.
 */

export interface Session {
	id: number;
	email: string;
	role: string;
	accessToken: string;
	refreshToken: string;
}

interface ApiEnvelope<T> {
	success: boolean;
	data: T;
	error?: string;
	message?: string;
}

interface LoginData {
	id: number;
	role?: string;
	accessToken: string;
	refreshToken: string;
}

interface Claims {
	role?: string;
	email?: string;
	exp?: number;
	[k: string]: unknown;
}

const KEY = "feriv-site-live.session";

/**
 * Where the sign-in API lives. In `npm run dev` it is empty: /api is called on
 * this origin and Vite proxies it. A production build is plain static files with
 * no proxy, so it calls the backend directly (the backend allows cross-origin
 * requests). Override with API_BASE_URL at build time.
 */
const API_BASE = (
	import.meta.env.API_BASE_URL || (import.meta.env.PROD ? "https://pg2-api.staging.sustlabs.com" : "")
).replace(/\/+$/, "");

export function decodeJwt(token: string): Claims | null {
	try {
		const part = token.split(".")[1];
		if (!part) return null;
		const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
		const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=");
		const json = decodeURIComponent(
			atob(padded)
				.split("")
				.map(c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
				.join(""),
		);
		return JSON.parse(json) as Claims;
	} catch {
		return null;
	}
}

export const isAdmin = (role: string | undefined) => (role ?? "").trim().toLowerCase() === "admin";

export function loadSession(): Session | null {
	try {
		const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
		return s && s.accessToken && isAdmin(s.role) ? s : null;
	} catch {
		return null;
	}
}

export function saveSession(s: Session) {
	localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession() {
	localStorage.removeItem(KEY);
}

async function post<T>(path: string, body: unknown): Promise<T> {
	let res: Response;
	try {
		res = await fetch(`${API_BASE}${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	} catch {
		throw new Error("Couldn't reach the server. Check your connection and try again.");
	}
	const json = (await res.json().catch(() => ({}))) as Partial<ApiEnvelope<T>>;
	if (!res.ok || json.success === false) {
		throw new Error(json.message || json.error || `Request failed with status ${res.status}`);
	}
	return json.data as T;
}

export async function login(email: string, password: string): Promise<Session> {
	const data = await post<LoginData>("/api/auth/login", { email, password }).catch((e: unknown) => {
		const msg = e instanceof Error ? e.message : "";
		throw new Error(
			msg.startsWith("Couldn't reach")
				? msg
				: `${msg.replace(/\.?$/, ".")} Use your SustLabs commercial (COM) credentials.`,
		);
	});
	const claims = decodeJwt(data.accessToken) ?? {};
	const role = data.role ?? claims.role ?? "";
	if (!isAdmin(role)) {
		throw new Error(
			role
				? `This view is for administrators. Your account's role is ${role}.`
				: "Couldn't verify this account's role. Please try again or contact support.",
		);
	}
	const session: Session = {
		id: data.id,
		email: claims.email ?? email,
		role,
		accessToken: data.accessToken,
		refreshToken: data.refreshToken,
	};
	saveSession(session);
	return session;
}

/**
 * Keeps a stored session usable: if the access token has expired, swaps the
 * refresh token for a new pair. Returns null when that fails (sign in again).
 */
export async function ensureFresh(s: Session): Promise<Session | null> {
	const exp = decodeJwt(s.accessToken)?.exp;
	if (!exp || exp * 1000 > Date.now() + 30_000) return s;
	try {
		const data = await post<{ accessToken: string; refreshToken: string }>("/api/auth/refresh", {
			refreshToken: s.refreshToken,
		});
		const next = { ...s, accessToken: data.accessToken, refreshToken: data.refreshToken };
		saveSession(next);
		return next;
	} catch {
		clearSession();
		return null;
	}
}
