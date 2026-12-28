// The limits plugin's pure presentation helpers: percent clamping, the context meter's colour bands and the reset
// countdown. Kept free of Pi Roam imports so tests run without a worker.

/** The colour band of a meter, as Elanor's `Meter` and the chat's context meter name it. */
export type LimitsSemantic = "neutral" | "warning" | "negative";

/** How full a window is, 0 to 100; a value that isn't a finite number counts as empty. */
export function clampPercent(percent: number): number {
	return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
}

/**
 * A meter's band: neutral below 80% used, warning from 80%, negative from 95% — the chat context meter's own
 * thresholds (`plugins/transcript/figures.tsx`).
 */
export function semanticOf(usedPercent: number): LimitsSemantic {
	const share = clampPercent(usedPercent) / 100;
	return share < 0.8 ? "neutral" : share < 0.95 ? "warning" : "negative";
}

/** How long from `nowMs` until `untilMs`, in at most two units ("45s", "12m", "1h 47m", "6d 3h", "2d"); "now" past it. */
export function countdown(untilMs: number, nowMs: number): string {
	const remaining = untilMs - nowMs;
	if (!Number.isFinite(remaining) || remaining <= 0) return "now";
	const seconds = Math.floor(remaining / 1000);
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		const rest = minutes % 60;
		return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
	}
	const days = Math.floor(hours / 24);
	const rest = hours % 24;
	return rest > 0 ? `${days}d ${rest}h` : `${days}d`;
}
