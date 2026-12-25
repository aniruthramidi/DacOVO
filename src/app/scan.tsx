import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { extractTrackingId } from "@/lib/scanId";
import { ThemeColors, useTheme } from "@/lib/theme";

/** Barcode / QR scan for a tracking ID.
 * Native: expo-camera. PWA/web: getUserMedia + BarcodeDetector when the
 * browser supports it (Chrome/Android), with image-upload and paste
 * fallbacks everywhere. Camera frames are processed on-device only —
 * nothing is uploaded. */
export default function Scan() {
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState("");
  const [msg, setMsg] = useState("");
  const [webState, setWebState] = useState<"idle" | "live" | "unsupported" | "denied">(() =>
    Platform.OS === "web" && (!(globalThis as any).BarcodeDetector
      || typeof navigator === "undefined"
      || !navigator.mediaDevices?.getUserMedia) ? "unsupported" : "idle");
  const done = useRef(false);
  const [torch, setTorch] = useState(false);
  const lastBad = useRef(0);
  const videoHost = useRef<any>(null);

  function accept(raw: string) {
    if (done.current) return;
    const id = extractTrackingId(raw);
    if (!id) {
      if (Date.now() - lastBad.current > 2500) {
        lastBad.current = Date.now();
        setMsg("No tracking ID found in that code. Try again or paste it below.");
      }
      return;
    }
    done.current = true;
    router.replace(`/add?trackingId=${encodeURIComponent(id)}`);
  }

  // Web/PWA camera via BarcodeDetector (no upload; frames stay on device).
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const w = globalThis as any;
    if (!w.BarcodeDetector || typeof navigator === "undefined"
        || !navigator.mediaDevices?.getUserMedia
        || typeof document === "undefined") return;
    let stream: any; let timer: any; let cancelled = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t: any) => t.stop()); return; }
        const host = videoHost.current as unknown as HTMLElement | null;
        const video = document.createElement("video");
        video.setAttribute("playsinline", "true");
        video.muted = true; video.srcObject = stream;
        video.style.width = "100%"; video.style.height = "100%";
        video.style.objectFit = "cover";
        host?.appendChild(video);
        await video.play();
        setWebState("live");
        const detector = new w.BarcodeDetector({
          formats: ["qr_code", "code_128", "code_39", "ean_13", "ean_8",
            "upc_a", "upc_e", "itf", "codabar", "data_matrix", "pdf417"] });
        timer = setInterval(async () => {
          try {
            const codes = await detector.detect(video);
            if (codes?.[0]?.rawValue) accept(codes[0].rawValue);
          } catch { /* frame not ready */ }
        }, 350);
      } catch {
        if (!cancelled) setWebState("denied");
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stream?.getTracks?.().forEach((t: any) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pickImageWeb() {
    if (Platform.OS !== "web" || typeof document === "undefined"
        || typeof document.createElement !== "function") return;
    const w = globalThis as any;
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!w.BarcodeDetector) {
        setMsg("This browser can't read barcodes from images. Paste the tracking ID below.");
        return;
      }
      try {
        const bmp = await createImageBitmap(file);
        const codes = await new w.BarcodeDetector().detect(bmp);
        if (codes?.[0]?.rawValue) accept(codes[0].rawValue);
        else setMsg("No barcode found in that image. Try a clearer photo or paste the ID.");
      } catch {
        setMsg("Could not read that image. Paste the tracking ID below.");
      }
    };
    input.click();
  }

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.wrap}
      keyboardShouldPersistTaps="handled">
      <Text style={s.sub}>Point the camera at the parcel label barcode or QR code.
        Scanning happens on this device — no image is uploaded.</Text>

      {Platform.OS === "web" ? (
        <>
          {webState === "unsupported" || webState === "denied" ? (
            <View style={s.camera}>
              <Text style={s.msg}>{webState === "denied"
                ? "Camera permission was denied."
                : "Live scanning is not supported in this browser."}</Text>
            </View>
          ) : (
            <View style={s.cameraWrap}>
              <View ref={videoHost} style={s.cameraFill}
                accessibilityLabel="Camera preview" />
              <View style={s.frame} pointerEvents="none" />
              {webState === "idle" && (
                <Text style={s.cameraHint}>Starting camera…</Text>)}
            </View>)}
          {webState === "unsupported" && (
            <Text style={s.msg}>Live scanning is not supported in this browser
              (try Chrome on Android). Use a photo or paste the ID below.</Text>)}
          {webState === "denied" && (
            <Text style={s.msg}>Camera permission was denied. Allow camera for
              this site, or use a photo / paste the ID below.</Text>)}
          <Pressable style={s.secondary} onPress={pickImageWeb}
            accessibilityRole="button" accessibilityLabel="Scan from a photo">
            <Text style={s.secondaryT}>Scan from a photo</Text>
          </Pressable>
        </>
      ) : permission?.granted ? (
        <View style={s.cameraWrap}>
        <CameraView style={s.cameraFill} facing="back" enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39",
            "ean13", "ean8", "upc_a", "upc_e", "itf14", "codabar",
            "datamatrix", "pdf417"] }}
          onBarcodeScanned={({ data }) => accept(data)} />
        <View style={s.frame} pointerEvents="none" />
        <Pressable onPress={() => setTorch(!torch)}
          accessibilityRole="button" accessibilityState={{ selected: torch }}
          accessibilityLabel={torch ? "Turn torch off" : "Turn torch on"}
          style={{ position: "absolute", right: 12, bottom: 12,
            width: 48, height: 48, borderRadius: 24,
            backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center",
            justifyContent: "center" }}>
          <Ionicons name={torch ? "flashlight" : "flashlight-outline"}
            size={22} color="#FFFFFF" />
        </Pressable>
        </View>
      ) : (
        <View style={s.camera}>
          <Text style={s.msg}>Camera is used only to scan the tracking barcode.</Text>
          {permission && !permission.canAskAgain ? (<>
            <Text style={s.msg}>Camera is blocked for Dacovo. Allow it in
              phone settings, or paste the ID below.</Text>
            <Pressable style={s.btn} onPress={() => Linking.openSettings()}
              accessibilityRole="button" accessibilityLabel="Open phone settings">
              <Text style={s.btnT}>Open settings</Text>
            </Pressable>
          </>) : (
            <Pressable style={s.btn} onPress={requestPermission}
              accessibilityRole="button" accessibilityLabel="Allow camera">
              <Text style={s.btnT}>Allow camera</Text>
            </Pressable>)}
        </View>
      )}

      {!!msg && <Text style={s.msg} accessibilityLiveRegion="polite">{msg}</Text>}
      <Text style={s.label}>Or paste tracking ID</Text>
      <TextInput style={s.input} value={manual}
        onChangeText={(v) => { setManual(v); setMsg(""); }}
        placeholder="e.g. 2821234567890" placeholderTextColor={colors.placeholder}
        autoCapitalize="characters" autoCorrect={false}
        returnKeyType="done" onSubmitEditing={() => accept(manual)}
        accessibilityLabel="Paste tracking ID" />
      <Pressable style={[s.btn, !manual.trim() && { opacity: 0.45 }]}
        onPress={() => accept(manual)} disabled={!manual.trim()}
        accessibilityRole="button" accessibilityLabel="Use this tracking ID"
        accessibilityState={{ disabled: !manual.trim() }}>
        <Text style={s.btnT}>Use this ID</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  scroll: { flex: 1, backgroundColor: c.bg },
  wrap: { padding: 20, paddingBottom: 120, width: "100%",
    maxWidth: 820, alignSelf: "center" },
  sub: { color: c.textMuted, lineHeight: 20, marginBottom: 16 },
  cameraWrap: { height: 320, borderRadius: 20, overflow: "hidden",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cameraFill: { flex: 1 },
  frame: { position: "absolute", left: "12%", right: "12%",
    top: "22%", bottom: "22%", borderWidth: 2, borderRadius: 16,
    borderColor: c.accent },
  cameraHint: { position: "absolute", bottom: 14, alignSelf: "center",
    color: "#FFFFFF", fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 6 },
  camera: { height: 320, borderRadius: 20, overflow: "hidden",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    alignItems: "center", justifyContent: "center", padding: 16, gap: 14 },
  msg: { color: c.textSecondary, lineHeight: 20, marginTop: 14, textAlign: "center" },
  label: { color: c.textSecondary, fontWeight: "700", marginTop: 22, marginBottom: 8 },
  input: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, color: c.text, padding: 14, fontSize: 16, minHeight: 50 },
  btn: { backgroundColor: c.accent, borderRadius: 15, padding: 14, minHeight: 50,
    alignItems: "center", marginTop: 20 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  secondary: { borderWidth: 1, borderColor: c.border, borderRadius: 16,
    padding: 16, minHeight: 52, justifyContent: "center", alignItems: "center", marginTop: 14, backgroundColor: c.surface },
  secondaryT: { color: c.text, fontWeight: "700", fontSize: 15 },
}); }
