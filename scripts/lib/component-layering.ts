// Register §21 "consistent shared component architecture": a component used by
// more than one screen area lives in src/lib/components; route folders keep
// components only their own area uses; src/lib never reaches into src/routes.
import path from "node:path";

export const routeArea = (file: string) =>
	file
		.split("/")
		.slice(0, file.includes("/(navbar)/") ? 5 : 4)
		.join("/");

export const svelteImports = (file: string, text: string): string[] =>
	[...text.matchAll(/from\s+["']([^"']+\.svelte)["']/g)].flatMap(
		([, spec]) => {
			if (spec === undefined)
				throw new Error("Svelte import is missing its path");
			if (spec.startsWith("."))
				return [
					path.posix.normalize(
						path.posix.join(path.posix.dirname(file), spec),
					),
				];
			if (spec.startsWith("$routes/"))
				return [`src/routes/${spec.slice(8)}`];
			return [];
		},
	);

export const layeringViolations = (files: { path: string; text: string }[]) =>
	files.flatMap((f) =>
		svelteImports(f.path, f.text)
			.filter((target) => target.startsWith("src/routes/"))
			.filter(
				(target) =>
					f.path.startsWith("src/lib/") ||
					routeArea(f.path) !== routeArea(target),
			)
			.map((target) => `${f.path} -> ${target}`),
	);
