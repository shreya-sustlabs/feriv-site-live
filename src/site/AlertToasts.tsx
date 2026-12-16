import { useState } from "react";
import { ago } from "../format";
import { alertTitle, occurrenceId } from "../live/alerts";
import { I } from "../ui/kit";
import { useSite } from "./SiteData";

/** Pop-ups for AR / SC / EL on every page. Each stays until dismissed or the alert stops. */
export function AlertToasts({ onOpen }: { onOpen: () => void }) {
	const { alerts, now } = useSite();
	const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
	const dismiss = (id: string) => setDismissed(d => new Set(d).add(id));
	const shown = alerts.filter(a => !dismissed.has(occurrenceId(a))).slice(0, 3);
	return (
		<div className="alerts15" role="alert">
			{shown.map(a => {
				const id = occurrenceId(a);
				return (
					<div key={id} className="alert15">
						<I n="alert" />
						<div>
							<b>{alertTitle(a)}</b>
							<small>
								Check the panel now{a.value ? ` · ${a.value}` : ""} · <span aria-hidden="true">{ago(a.since, now)}</span>
							</small>
						</div>
						<button
							onClick={() => {
								dismiss(id);
								onOpen();
							}}
						>
							View
						</button>
						<button aria-label={`Dismiss ${alertTitle(a)}`} onClick={() => dismiss(id)}>
							<I n="close" />
						</button>
					</div>
				);
			})}
		</div>
	);
}
