import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
export default function Layout() {
  return (<>
    <StatusBar style="light" />
    <Stack screenOptions={{ headerStyle: { backgroundColor: "#0B0F14" },
      headerTintColor: "#fff", contentStyle: { backgroundColor: "#0B0F14" } }}>
      <Stack.Screen name="index" options={{ title: "Trackly" }} />
      <Stack.Screen name="add" options={{ title: "Add parcel" }} />
      <Stack.Screen name="parcel/[id]" options={{ title: "Parcel" }} />
      <Stack.Screen name="gmail" options={{ title: "Connect Gmail" }} />
    </Stack>
  </>);
}
