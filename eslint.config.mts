import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
		// Vendored Claude Code skills (pstack), not part of the plugin.
		'.claude',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		rules: {
			// Settings search on Obsidian 1.13+ needs `getSettingDefinitions()`; the settings tab moves to
			// it in its own change, and `display()` stays for the older apps `minAppVersion` allows.
			'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
		},
	},
	{
		// Unit tests run in Node, never inside Obsidian.
		files: ['tests/**/*.ts'],
		languageOptions: {
			globals: {
				...globals.node,
			},
		},
		rules: {
			'obsidianmd/no-nodejs-modules': 'off',
			'@typescript-eslint/no-floating-promises': 'off',
			// The `obsidian` test double loads the `moment` Obsidian bundles, which no plugin code may import.
			'@typescript-eslint/no-restricted-imports': 'off',
		},
	},
);
