import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"#components": fileURLToPath(new URL("./src/components", import.meta.url)),
			"#utils": fileURLToPath(new URL("./src/utils", import.meta.url)),
		},
	},
	test: {
		environment: "node",
		globals: true,
		include: ["src/**/*.test.ts"],
	},
});
