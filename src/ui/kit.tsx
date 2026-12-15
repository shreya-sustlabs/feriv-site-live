import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import sprite from "./sprite.svg?raw";

/** The prototype's icon sprite (symbols `i-<name>`), mounted once. */
export function Sprite() {
	return (
		<svg
			width="0"
			height="0"
			style={{ position: "absolute" }}
			aria-hidden="true"
			dangerouslySetInnerHTML={{ __html: `<defs>${sprite}</defs>` }}
		/>
	);
}

export function I({ n, className }: { n: string; className?: string }) {
	return (
		<svg className={className} aria-hidden="true">
			<use href={`#i-${n}`} />
		</svg>
	);
}

/* ── Sheet (bottom sheet / dialog) and toasts ─────────────────────────── */

interface UiApi {
	openSheet: (node: ReactNode) => void;
	closeSheet: () => void;
	toast: (msg: string) => void;
}

const UiContext = createContext<UiApi | null>(null);

export function useUi() {
	const ui = useContext(UiContext);
	if (!ui) throw new Error("useUi must be used within UiProvider");
	return ui;
}

export function UiProvider({ children }: { children: ReactNode }) {
	const [sheet, setSheet] = useState<ReactNode>(null);
	const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);

	const closeSheet = useCallback(() => setSheet(null), []);
	const toast = useCallback((msg: string) => {
		const id = Date.now() + Math.random();
		setToasts(t => [...t, { id, msg }].slice(-3));
		setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
	}, []);

	useEffect(() => {
		if (!sheet) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [sheet]);

	return (
		<UiContext.Provider value={{ openSheet: setSheet, closeSheet, toast }}>
			{children}
			{sheet && (
				<>
					<div className="scrim" onClick={closeSheet} />
					<div className="sheetwrap">
						<div className="sheet" role="dialog" aria-modal="true" tabIndex={-1}>
							{sheet}
						</div>
					</div>
				</>
			)}
			<div className="toasts" role="status" aria-live="polite">
				{toasts.map(t => (
					<div key={t.id} className="toast">
						<span>{t.msg}</span>
					</div>
				))}
			</div>
		</UiContext.Provider>
	);
}
