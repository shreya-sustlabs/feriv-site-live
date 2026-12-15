import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
	// API_PROXY_TARGET has no VITE_ prefix, so it never reaches the browser bundle.
	// The login call goes to /api on this origin and is proxied, as in feriv-enterprise.
	const env = loadEnv(mode, process.cwd(), "");
	const apiTarget = env.API_PROXY_TARGET || "https://pg2-api.staging.sustlabs.com";

	return {
		plugins: [react()],
		// Variables with these prefixes are built into the browser bundle (they hold
		// public URLs only). API_PROXY_TARGET has no such prefix and stays server-side.
		envPrefix: ["VITE_", "API_BASE_URL", "LOGGER_MQTT_URL", "METER_MQTT_URL"],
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
