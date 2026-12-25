import { useRouter } from "expo-router";
import { Onboarding } from "@/components/Onboarding";

/** Replay onboarding (Settings → Replay onboarding). First launch
 * shows the same flow as an overlay from the root layout. */
export default function OnboardingScreen() {
  const router = useRouter();
  return <Onboarding onDone={() => {
    if (router.canGoBack()) router.back();
    else router.navigate("/");
  }} />;
}
