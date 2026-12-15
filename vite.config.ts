import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
	// API_PROXY_TARGET has no VITE_ prefix, so it never reaches the browser bundle.
	// The login call goes to /api on this origin and is proxied, as in feriv-enterprise.
	const env = loadEnv(mode, process.cwd(), "");
	const apiTarget = env.API_PROXY_TARGET || "https://pg2-api.staging.sustlabs.com";

	return {
		plugins: [react()],
		server: {
			port: 5180,
			proxy: { "/api": { target: apiTarget, changeOrigin: true } },
		},
		preview: {
			port: 5180,
			proxy: { "/api": { target: apiTarget, changeOrigin: true } },
		},
	};
});
