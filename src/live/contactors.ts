/**
 * ContactorControl encoding for stmUpdateTopic/<meter-id> (from meter-live):
 *   { "ContactorControl": { "Contactor": [b1, b2, b3, b4, b5] } }
 * 5 bytes = 40 contactors; bit = 1 → ON. Contactor n is bit (n − 1) % 8 of
 * byte ⌊(n − 1) / 8⌋, so 48 = contactors 5 and 6 ON.
 *
 * A command sets ALL 40 at once, so callers must send the full current state.
 * Only contactors 5–7 are fitted; every other bit is sent as 0 (all ON = [112,0,0,0,0]).
 */
import { FITTED_CONTACTORS } from "../config";

export const CONTACTOR_COUNT = 40;

export function encodeContactors(on: readonly boolean[]): number[] {
	const bytes = [0, 0, 0, 0, 0];
	for (let n = 1; n <= CONTACTOR_COUNT; n++) {
		if (on[n - 1]) bytes[Math.floor((n - 1) / 8)] |= 1 << ((n - 1) % 8);
	}
	return bytes;
}

export function decodeContactors(bytes: readonly number[]): boolean[] {
	return Array.from({ length: CONTACTOR_COUNT }, (_, i) => (((bytes[Math.floor(i / 8)] ?? 0) >> (i % 8)) & 1) === 1);
}

export const contactorPayload = (on: readonly boolean[]) => ({
	ContactorControl: {
		Contactor: encodeContactors(on.map((v, i) => v && FITTED_CONTACTORS.includes(i + 1))),
	},
});

/** The Contactor array from a message on the control topic, if it is one. */
export function readContactorMessage(data: unknown): number[] | null {
	const c = (data as { ContactorControl?: { Contactor?: unknown } } | null)?.ContactorControl?.Contactor;
	return Array.isArray(c) && c.length === 5 && c.every(b => Number.isInteger(b) && b >= 0 && b <= 255)
		? (c as number[])
		: null;
}
