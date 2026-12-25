import { useEffect } from "react";
import { AppState, KeyboardAvoidingView, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { DrawerProvider, HamburgerButton } from "@/components/AppDrawer";
import { AccountButton } from "@/components/AccountButton";
import { BackButton } from "@/components/BackButton";
import { Dock } from "@/components/Dock";
import { processAutoImportQueue } from "@/lib/autoImport";
// Importing refresh registers the hourly background task at top level.
import { initNotifications, startForegroundScheduler } from "@/lib/refresh";

function ThemedStack() {
  const { colors, scheme } = useTheme();
  const router = useRouter();
  useEffect(() => {
    const stopNotifications = initNotifications((parcelId) =>
      router.push(`/parcel/${parcelId}`));
    const stopScheduler = startForegroundScheduler();
    // Android auto-import: drain queued delivery notifications on
    // launch and whenever the app returns to the foreground.
    processAutoImportQueue().catch(() => {});
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") processAutoImportQueue().catch(() => {});
    });
    return () => {
      stopNotifications(); stopScheduler(); appState.remove();
    };
    // Router identity is stable; run once on launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <KeyboardAvoidingView style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: "slide_from_right",
        animationDuration: 220,
        gestureEnabled: true,
        headerTitleStyle: { fontWeight: "800", fontSize: 17 },
        headerBackTitle: "Back",
        // Visible red-accent back button on every non-home route
        // (Home overrides with the hamburger below).
        headerBackVisible: false,
        headerLeft: () => <BackButton />,
        headerRight: () => <AccountButton />,
      }}>
        <Stack.Screen name="index" options={{
          title: "Dacovo",
          headerLeft: () => <HamburgerButton />,
        }} />
        <Stack.Screen name="add" options={{ title: "Add parcel" }} />
        <Stack.Screen name="scan" options={{ title: "Scan barcode" }} />
        <Stack.Screen name="estimate" options={{ title: "Shipping estimator" }} />
        <Stack.Screen name="parcel/[id]" options={{ title: "Parcel" }} />
        <Stack.Screen name="gmail" options={{ title: "Connect Gmail" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="import" options={{ title: "Import parcels" }} />
        <Stack.Screen name="tools" options={{ title: "Utilities" }} />
        <Stack.Screen name="shipping" options={{ title: "Shipping" }} />
        <Stack.Screen name="family" options={{ title: "Family & sharing" }} />
        <Stack.Screen name="delivery" options={{ title: "Delivery" }} />
        <Stack.Screen name="account" options={{ title: "Account", headerRight: () => null }} />
        <Stack.Screen name="share" options={{ title: "Shared parcel", headerRight: () => null }} />
        <Stack.Screen name="legal" options={{ title: "Privacy & terms" }} />
      </Stack>
      </KeyboardAvoidingView>
    </>
  );
}

export default function Layout() {
  return (
    <ThemeProvider>
      <DrawerProvider>
        <ThemedStack />
        <Dock />
      </DrawerProvider>
    </ThemeProvider>
  );
}
