// The plugin's texts.

import { formatNumber, formatTime } from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

const PERCENT: Intl.NumberFormatOptions = { style: "percent" };
/** The reset's clock time; the 5-hour window only needs this. */
const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
/** The reset's day and clock time, for the week and month. */
const DAY_CLOCK: Intl.DateTimeFormatOptions = {
	weekday: "short",
	day: "numeric",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
};

/** A used share as people read it ("9% used"), as the chat's context figure writes it. */
function used(percent: number): string {
	return `${formatNumber(percent / 100, PERCENT)} used`;
}

/** When a reset is, in words for a label or tip ("resets in 1h 47m", "resets now"). */
function when(countdown: string): string {
	return countdown === "now" ? "resets now" : `resets in ${countdown}`;
}

/** The plugin's messages, by key. */
export const messages = limitsPlugin.messages({
	en: {
		used,
		resets: "Resets",
		/** The reset row's value: the countdown and the local time, formatted inside the language context. */
		resetAt: (countdown: string, resetsAt: string, day: boolean) =>
			`${countdown === "now" ? "now" : `in ${countdown}`} · ${formatTime(resetsAt, day ? DAY_CLOCK : CLOCK)}`,
		/** The ring button's accessible name: the 5-hour limit, its used share and when it resets. */
		buttonLabel: (label: string, percent: number, countdown: string) =>
			`${label} limit: ${used(percent)}, ${when(countdown)}`,
		/** The hover tooltip: its used share and when it resets. */
		tip: (percent: number, countdown: string) => `${used(percent)} · ${when(countdown)}`,
	},
});
