import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "studio.vikon.companion",
  appName: "Vikon Companion",
  webDir: "mobile/www",
  android: {
    backgroundColor: "#050508",
    allowMixedContent: true,
  },
  server: {
    androidScheme: "http",
    cleartext: true,
  },
};

export default config;
