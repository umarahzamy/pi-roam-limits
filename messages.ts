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
		loading: "Loading…",
		/** The reset row's value: the countdown and the local time, formatted inside the language context. */
		resetAt: (countdown: string, resetsAt: string, day: boolean) =>
			`${countdown === "now" ? "now" : `in ${countdown}`} · ${formatTime(resetsAt, day ? DAY_CLOCK : CLOCK)}`,
		/** A window the source says starts on the first request (no reset instant yet). */
		startsOnFirstRequest: "Starts on first request",
		/** The ring button's accessible name: source, window, used share and when it resets. */
		buttonLabel: (source: string, label: string, percent: number, countdown: string) =>
			`${source} · ${label} limit: ${used(percent)}, ${when(countdown)}`,
		/** The ring button's accessible name for a window that starts on the first request. */
		buttonLabelUnstarted: (source: string, label: string, percent: number) =>
			`${source} · ${label} limit: ${used(percent)}, starts on first request`,
		/** The hover tooltip: source, window, used share and when it resets. */
		tip: (source: string, label: string, percent: number, countdown: string) =>
			`${source} · ${label} limit: ${used(percent)} · ${when(countdown)}`,
		/** The hover tooltip for a window that starts on the first request. */
		tipUnstarted: (source: string, label: string, percent: number) =>
			`${source} · ${label} limit: ${used(percent)} · starts on first request`,
		/** A problem's hover/accessible text: source or provider, then the reason. */
		problem: (source: string, message: string) => `${source}: ${message}`,
		missingKey: "No API key — sign in to the model provider",
		expiredKey: (where: string) => `API key expired — re-sign in or create a new key in ${where}`,
		invalidKey: "API key invalid — check the key in the model provider's settings",
		signInAgain: "Sign in again in the model provider's settings",
		keyFailed: "Couldn't read the provider's API key",
		configuredProvider: "Limits can't read a customized provider's key yet",
		providerAuth: "Couldn't get the provider's API key",
		noSubscription: (plan: string) => `No active ${plan}`,
		forbidden: "This key can't read usage",
		forbiddenVercel: "This key can't read Token Pass usage — use a standard AI Gateway key",
		balanceUnavailable: "Couldn't read Token Pass balance right now",
		noTokenPass: "No Token Pass data — check the key's team has an active Token Pass",
		timeout: "Request timed out",
		networkError: "Couldn't reach the usage service",
		malformed: "Unexpected usage answer",
		unauthorized: "Pi sign-in rejected",
		httpError: (status: number) => `Usage service returned HTTP ${status}`,
		untracked: "Limits are not tracked for this provider",
		noProvider: "No model provider selected",
	},
});
