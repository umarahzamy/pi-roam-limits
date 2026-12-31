// Which API key a source uses on one fetch: the login shell's value (followed live by Pi's shell environment plugin)
// wins over the server process's own environment, so keys in shell startup files take effect without a server restart.

/**
 * Resolves `envVar`'s key: a non-empty value from the followed login shell (`shellKeys`), else the server process
 * environment, else the empty string. Never logs or returns anything but the key itself.
 */
export function resolveApiKey(
	envVar: string,
	shellKeys: ReadonlyMap<string, string>,
	processEnv: Readonly<Record<string, string | undefined>>,
): string {
	const followed = shellKeys.get(envVar);
	if (followed !== undefined && followed !== "") return followed;
	return processEnv[envVar] ?? "";
}
