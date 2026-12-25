import { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { DrawerProvider, HamburgerButton } from "@/components/AppDrawer";
// Importing refresh registers the hourly background task at top level.
import { initNotifications, startForegroundScheduler } from "@/lib/refresh";

function ThemedStack() {
  const { colors, scheme } = useTheme();
  const router = useRouter();
  useEffect(() => {
    const stopNotifications = initNotifications((parcelId) =>
      router.push(`/parcel/${parcelId}`));
    const stopScheduler = startForegroundScheduler();
    return () => { stopNotifications(); stopScheduler(); };
    // Router identity is stable; run once on launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: "slide_from_right",
        animationDuration: 220,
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
        <Stack.Screen name="tools" options={{ title: "Tools" }} />
        <Stack.Screen name="account" options={{ title: "Account" }} />
        <Stack.Screen name="share" options={{ title: "Shared parcel" }} />
        <Stack.Screen name="legal" options={{ title: "Privacy & terms" }} />
      </Stack>
    </>
  );
}

export default function Layout() {
  return (
    <ThemeProvider>
      <DrawerProvider>
        <ThemedStack />
      </DrawerProvider>
    </ThemeProvider>
  );
}
