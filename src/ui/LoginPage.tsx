import { useState, type FormEvent } from "react";
import { login, type Session } from "../auth/session";

/** SustLabs sign-in (same /api/auth/login as feriv-enterprise). Administrators only. */
export function LoginPage({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		try {
			onSignedIn(await login(email.trim(), password));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setBusy(false);
		}
	};

	return (
		<div className="login15">
			<form className="card login15card" onSubmit={submit}>
				<div className="brand brand14" style={{ padding: "0 0 22px" }}>
					<i className="flogo14" role="img" aria-label="Feriv" />
					<span className="ext14">ENTERPRISE</span>
				</div>
				<h1 className="h1" style={{ fontSize: 24 }}>
					Sign in with SustLabs
				</h1>
				<p className="lede" style={{ fontSize: 13 }}>
					Live site view for administrators.
				</p>
				<label className="login15field">
					Email
					<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
				</label>
				<label className="login15field">
					Password
					<input
						type="password"
						autoComplete="current-password"
						value={password}
						onChange={e => setPassword(e.target.value)}
						required
					/>
				</label>
				{error && (
					<p className="login15err" role="alert">
						{error}
					</p>
				)}
				<button className="btn primary" type="submit" disabled={busy} style={{ width: "100%", padding: 12, marginTop: 6 }}>
					{busy ? "Signing in…" : "Sign in"}
				</button>
			</form>
		</div>
	);
}
