import appConfig from "../../app.json";

// Single source of truth: app.json expo.version (1.4.0).
// Do not use Constants.expoConfig.version for display: on web/PWA it
// can report the Expo default "1.0.0" instead of the app version.
export const APP_VERSION: string = appConfig.expo.version;
