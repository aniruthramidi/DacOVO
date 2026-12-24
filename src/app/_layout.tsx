import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { DrawerProvider, HamburgerButton } from "@/components/AppDrawer";

function ThemedStack() {
  const { colors, scheme } = useTheme();
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}>
        <Stack.Screen name="index" options={{
          title: "Trackly",
          headerLeft: () => <HamburgerButton />,
        }} />
        <Stack.Screen name="add" options={{ title: "Add parcel" }} />
        <Stack.Screen name="parcel/[id]" options={{ title: "Parcel" }} />
        <Stack.Screen name="gmail" options={{ title: "Connect Gmail" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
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
