// The OpenCode Go limits snapshot: the data the server's usage route answers and the page's ring and popup draw.
// Data only: every facet imports it.

/** Which quota window a limit is: the rolling 5-hour session, the week, or the month. */
export type LimitsWindowKind = "session" | "weekly" | "monthly";

/** One quota window's used share and next reset. */
export type LimitsWindow = {
	readonly kind: LimitsWindowKind;
	/** The window's name for people, from its source ("5-hour", "Weekly", "Monthly"). */
	readonly label: string;
	/** Used share, 0 to 100. */
	readonly usedPercent: number;
	/** ISO 8601 instant when the window resets. */
	readonly resetsAt: string;
};

/** One source's limits at a moment. */
export type LimitsSnapshot = {
	/** The source's stable id ("opencode-go"). */
	readonly source: string;
	/** The source's name for people ("OpenCode Go"). */
	readonly sourceLabel: string;
	/** The window with kind "session" first, then the rest in the source's order. */
	readonly windows: readonly LimitsWindow[];
	/** When the server read it, in milliseconds since the epoch. */
	readonly checkedAt: number;
};

/** What the usage route and the page's fetch say: a snapshot, no key for the source (unavailable), or a failure. */
export type LimitsAnswer =
	| { readonly kind: "ok"; readonly snapshot: LimitsSnapshot }
	| { readonly kind: "unavailable"; readonly reason: string }
	| { readonly kind: "error"; readonly reason: string };
