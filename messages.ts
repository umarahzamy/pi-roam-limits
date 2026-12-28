// The plugin's texts.

import { formatNumber } from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

const PERCENT: Intl.NumberFormatOptions = { style: "percent" };

/** A used share as people read it ("9% used"), as the chat's context figure writes it. */
function used(percent: number): string {
	return `${formatNumber(percent / 100, PERCENT)} used`;
}

/** The plugin's messages, by key. */
export const messages = limitsPlugin.messages({
	en: {
		used,
		resetsIn: "Resets in",
		resetAt: (countdown: string, at: string) => `${countdown} · ${at}`,
		/** The ring button's accessible name: the 5-hour limit, its used share and when it resets. */
		buttonLabel: (label: string, percent: number, countdown: string) =>
			`${label} limit: ${used(percent)}, resets in ${countdown}`,
		/** The button's hover tip: its used share and when it resets. */
		tip: (percent: number, countdown: string) => `${used(percent)} · resets in ${countdown}`,
	},
});
