// Maps the `obsidian` module, which exists only inside the app, to the test double next to this
// file. Resolving it through the next hook lets tsx load the TypeScript.

interface ResolveContext {
	parentURL?: string;
}
type NextResolve = (specifier: string, context: ResolveContext) => Promise<unknown>;

export async function resolve(specifier: string, context: ResolveContext, next: NextResolve): Promise<unknown> {
	if (specifier !== 'obsidian') return next(specifier, context);
	return next('./obsidian-mock.ts', { ...context, parentURL: import.meta.url });
}
