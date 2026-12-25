import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { candidateToParcel, ImportCandidate, loadOtps, parseImportText,
  saveOtps, scamCheck, ScamResult, uid } from "@/lib/features";
import { loadParcels, normalizeTrackingId, saveParcels } from "@/lib/parcels";
import { SPACING, ThemeColors, useTheme } from "@/lib/theme";
import { Btn, Chip, FadeIn, Field, FloatingNotice, pageStyle, Row, Section } from "@/components/ui";
import { Alert } from "@/lib/alert";
import { dismissPending, loadPending, PendingCandidate,
  processAutoImportQueue, savePending } from "@/lib/autoImport";
import { AutoImportCard } from "@/components/AutoImportCard";

type Mode = "whatsapp" | "sms" | "screenshot" | "voice" | "scam";
const MODES: { id: Mode; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: "logo-whatsapp" },
  { id: "sms", label: "SMS", icon: "chatbubble-outline" },
  { id: "screenshot", label: "Screenshot", icon: "image-outline" },
  { id: "voice", label: "Voice", icon: "mic-outline" },
  { id: "scam", label: "Scam check", icon: "shield-checkmark-outline" },
];

/** Animated import: parcel cube glides along a dashed route while the
 * message is scanned, then candidates appear for review (ask-first). */
function ImportAnimation({ active, done }: { active: boolean; done: boolean }) {
  const { colors } = useTheme();
  const [trackW, setTrackW] = useState(280);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active) { anim.setValue(done ? 1 : 0); return; }
    anim.setValue(0);
    const loop = Animated.loop(Animated.timing(anim,
      { toValue: 1, duration: 1400, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, done, anim]);
  const x = anim.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, trackW - 88)] });
  const bob = anim.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, -7, 0, -7, 0] });
  return (
    <View style={{ height: 64, justifyContent: "center" }} accessibilityLabel="Import animation" onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}>
      <View style={{ height: 2, marginHorizontal: 8, borderTopWidth: 2,
        borderStyle: "dashed", borderColor: colors.borderStrong }} />
      <View style={{ position: "absolute", left: 0, top: 18 }}>
        <Ionicons name="chatbubble-ellipses-outline" size={26} color={colors.textMuted} />
      </View>
      <Animated.View style={{ position: "absolute", left: 24, top: 12,
        transform: [{ translateX: x }, { translateY: bob }] }}>
        <View style={{ width: 40, height: 40, borderRadius: 12,
          backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={done ? "checkmark" : "cube"} size={22} color={colors.onAccent} />
        </View>
      </Animated.View>
      <View style={{ position: "absolute", right: 0, top: 18 }}>
        <Ionicons name="home-outline" size={26} color={colors.accentIcon} />
      </View>
    </View>
  );
}

export default function ImportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const [mode, setMode] = useState<Mode>("whatsapp");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [tracked, setTracked] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [scam, setScam] = useState<ScamResult | null>(null);
  const [imageUri, setImageUri] = useState("");
  const [msg, setMsg] = useState("");
  const [listening, setListening] = useState(false);
  const [pending, setPending] = useState<PendingCandidate[]>([]);
  const [pendingPicked, setPendingPicked] = useState<Set<string>>(new Set());
  const recog = useRef<any>(null);

  // Auto-import queue: drain on focus, then show ask-before-add review.
  useFocusEffect(useCallback(() => {
    let live = true;
    (async () => {
      await processAutoImportQueue().catch(() => {});
      const list = await loadPending();
      if (!live) return;
      setPending(list);
      setPendingPicked(new Set(list
        .filter((c) => c.scam.level !== "danger")
        .map((c) => c.pendingId)));
    })();
    return () => { live = false; };
  }, []));

  async function addPending() {
    const chosen = pending.filter((c) => pendingPicked.has(c.pendingId));
    if (!chosen.length) return;
    const parcels = await loadParcels();
    const existing = new Set(parcels.map((p) =>
      normalizeTrackingId(p.trackingId)));
    const fresh = chosen.filter((c) =>
      !existing.has(normalizeTrackingId(c.trackingId)));
    await saveParcels([...fresh.map((c) => candidateToParcel(c)), ...parcels]);
    const rest = pending.filter((c) => !pendingPicked.has(c.pendingId));
    await savePending(rest);
    setPending(rest);
    setPendingPicked(new Set(rest
      .filter((c) => c.scam.level !== "danger").map((c) => c.pendingId)));
    setMsg(fresh.length
      ? `${fresh.length} auto-imported parcel(s) added.`
      : "Already tracked — nothing new added.");
  }
  async function dismissOne(c: PendingCandidate) {
    await dismissPending(c.pendingId);
    const rest = pending.filter((p) => p.pendingId !== c.pendingId);
    setPending(rest);
    setPendingPicked((prev) => {
      const next = new Set(prev); next.delete(c.pendingId); return next;
    });
    setMsg("Dismissed — Dacovo won't ask about this parcel again.");
  }

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    recog.current?.stop?.();
  }, []);
  const analyse = (raw: string) => {
    setBusy(true); setDone(false); setMsg("");
    // Short glide so the import animation is visible, then results.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const found = parseImportText(raw);
      const existing = new Set((await loadParcels()).map((p) =>
        normalizeTrackingId(p.trackingId)));
      setTracked(existing);
      setCandidates(found);
      setPicked(new Set(found.filter((c) => c.scam.level !== "danger"
        && !existing.has(normalizeTrackingId(c.trackingId)))
        .map((c) => c.trackingId)));
      setScam(scamCheck(raw));
      setBusy(false); setDone(true);
      if (!found.length) setMsg("No tracking ID found. Paste the full message, including the AWB / tracking number.");
    }, 900);
  };

  async function pickScreenshot() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setMsg("Photo permission denied. Paste the text from the screenshot instead."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"], quality: 0.9 });
    if (res.canceled || !res.assets?.[0]) return;
    const uri = res.assets[0].uri;
    setImageUri(uri); setBusy(true); setDone(false); setMsg("");
    let extracted = "";
    // Web: try on-device shape detection (BarcodeDetector / TextDetector
    // where the browser supports it). Native: no bundled OCR engine —
    // honest fallback is paste/voice/scan.
    if (Platform.OS === "web" && typeof window !== "undefined") {
      try {
        const img = new (window as any).Image();
        await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = uri; });
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const codes = await new BD().detect(img).catch(() => []);
          extracted = codes.map((c: any) => c.rawValue).join("\n");
        }
        if (!extracted && (window as any).TextDetector) {
          const texts = await new (window as any).TextDetector().detect(img).catch(() => []);
          extracted = texts.map((t: any) => t.rawValue).join("\n");
        }
      } catch { /* fallback below */ }
    }
    setBusy(false); setDone(true);
    if (extracted) { setText(extracted); analyse(extracted); }
    else setMsg("Screenshot attached. On-device OCR isn't available on this device/browser yet — paste the text from it below (or use Scan barcode) and Dacovo will extract the tracking ID. The image never leaves your device.");
  }

  function voice() {
    const SR = Platform.OS === "web" && typeof window !== "undefined"
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (!SR) {
      setMsg("Voice recognition isn't available here yet. Type or paste instead — e.g. “Track Delhivery 2821234567890”.");
      return;
    }
    if (listening) { recog.current?.stop(); setListening(false); return; }
    const r = new SR();
    r.lang = "en-IN"; r.interimResults = false;
    r.onresult = (e: any) => {
      const said = e.results?.[0]?.[0]?.transcript ?? "";
      setText(said); setListening(false); if (said) analyse(said);
    };
    r.onerror = () => { setListening(false); setMsg("Couldn't hear that. Try again or type it."); };
    r.onend = () => setListening(false);
    recog.current = r; setListening(true); r.start();
  }

  async function addPicked() {
    const chosen = candidates.filter((c) => picked.has(c.trackingId));
    if (!chosen.length) return;
    const parcels = await loadParcels();
    const existing = new Set(parcels.map((p) => normalizeTrackingId(p.trackingId)));
    const fresh = chosen.filter((c) => !existing.has(normalizeTrackingId(c.trackingId)));
    await saveParcels([...fresh.map((c) => candidateToParcel(c)), ...parcels]);
    const otps = chosen.filter((c) => c.otp);
    let otpSaved = false;
    if (otps.length) {
      try {
        const vault = await loadOtps();
        await saveOtps([...otps.map((c) => ({ id: uid(),
          label: `${c.courier} delivery OTP`, trackingId: c.trackingId,
          code: c.otp!, at: new Date().toISOString() })), ...vault]);
        otpSaved = true;
      } catch { /* encrypted vault unavailable — never plaintext */ }
    }
    Alert.alert("Added",
      `${fresh.length ? `${fresh.length} parcel(s) added` : "No new parcels — already tracked"}${otpSaved ? ", OTP saved to encrypted vault" : otps.length ? ". OTP was not saved (encrypted vault unavailable in this browser)" : ""}.`,
      [{ text: "Import more", style: "cancel" },
       { text: "View parcels", onPress: () => router.navigate("/") }]);
    setCandidates([]); setText(""); setDone(false); setScam(null);
  }

  const scamColor = scam?.level === "danger" ? colors.error
    : scam?.level === "caution" ? colors.text : colors.accentIcon;

  return (<>
    <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
      keyboardShouldPersistTaps="handled">
      <FadeIn>
        <Text style={pg.muted}>Paste a WhatsApp/SMS message, a screenshot, or speak — Dacovo finds the tracking ID and asks before adding. On Android you can also turn on auto-import below; it is off unless you enable it.</Text>
      </FadeIn>
      <FadeIn delay={30}><AutoImportCard /></FadeIn>
      {!!pending.length && (
        <FadeIn delay={45}>
          <Section title={`Waiting for review (${pending.length})`}
            icon="flash-outline"
            sub="Found by auto-import. Nothing is added until you tap Add.">
            <Row>
              <Chip label="Select all"
                accessibilityLabel="Select all waiting parcels"
                onPress={() => setPendingPicked(new Set(
                  pending.map((c) => c.pendingId)))} />
              <Chip label="Clear" accessibilityLabel="Clear waiting selection"
                onPress={() => setPendingPicked(new Set())} />
              <Text style={[pg.muted, { alignSelf: "center" }]}>
                {pendingPicked.size} of {pending.length} selected</Text>
            </Row>
            {pending.map((c) => (
              <View key={c.pendingId} style={s.candidate}>
                <Pressable
                  onPress={() => setPendingPicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(c.pendingId)) next.delete(c.pendingId);
                    else next.add(c.pendingId);
                    return next;
                  })} accessibilityRole="checkbox"
                  accessibilityState={{ checked: pendingPicked.has(c.pendingId) }}
                  accessibilityLabel={`${c.courier} ${c.trackingId} from ${c.source === "whatsapp" ? "WhatsApp" : "SMS"}${c.scam.level === "danger" ? ", scam warning" : ""}`}
                  hitSlop={6} style={{ padding: 4 }}>
                  <Ionicons name={pendingPicked.has(c.pendingId)
                      ? "checkbox" : "square-outline"}
                    size={24} color={c.scam.level === "danger"
                      ? colors.error : colors.accentIcon} />
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={pg.strong}>{c.courier} · {c.trackingId}</Text>
                  <Text style={pg.muted}>
                    {[c.source === "whatsapp" ? "WhatsApp" : "SMS", c.store,
                      c.codAmount ? `COD ${c.codAmount}` : "",
                      c.otpSaved ? "OTP saved to vault" : "",
                      c.scam.level === "danger"
                        ? "⚠ Scam warning — verify before adding" : "",
                      `${c.confidence}% match`]
                      .filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Pressable onPress={() => dismissOne(c)} hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Dismiss ${c.trackingId}`}
                  style={{ padding: 6 }}>
                  <Ionicons name="close-circle-outline" size={22}
                    color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
            <Btn label={`Add selected (${pendingPicked.size})`}
              icon="add-circle-outline" disabled={!pendingPicked.size}
              onPress={addPending} />
          </Section>
        </FadeIn>
      )}
      <Row>{MODES.map((m) => (
        <Chip key={m.id} label={m.label} icon={m.icon} on={mode === m.id}
          onPress={() => { setMode(m.id); setMsg("");
            setCandidates([]); setScam(null); setDone(false); }} />))}</Row>
      <ImportAnimation active={busy} done={done && !busy} />
      <FadeIn delay={60}>
        <Section title={MODES.find((m) => m.id === mode)!.label}
          icon={MODES.find((m) => m.id === mode)!.icon}
          sub={mode === "scam" ? "Check a delivery message before you tap or pay."
            : "Review first — nothing is added without your tap."}>
          {mode === "screenshot" && (
            <>
              {!!imageUri && <Image source={{ uri: imageUri }}
                style={{ height: 180, borderRadius: 14 }} resizeMode="contain"
                accessibilityLabel="Selected screenshot" />}
              <Btn label="Pick screenshot" icon="image-outline" onPress={pickScreenshot} />
            </>)}
          {mode === "voice" && (
            <Btn label={listening ? "Listening… tap to stop" : "Speak tracking ID"}
              icon="mic-outline" onPress={voice} />)}
          <Field label={mode === "scam" ? "Paste the suspicious message"
              : mode === "voice" ? "Or type it"
              : `Paste ${mode === "whatsapp" ? "WhatsApp" : mode === "sms" ? "SMS" : "screenshot"} text`}
            value={text} multiline
            onChangeText={(v) => { setText(v);
              if (candidates.length || scam) {
                setCandidates([]); setScam(null); setDone(false);
              } }}
            placeholder="e.g. Your Delhivery parcel AWB 2821234567890 is out for delivery. COD ₹499. OTP 4821" />
          <Btn label={busy ? "Scanning…" : mode === "scam" ? "Check message" : "Find parcels"}
            icon="search-outline" disabled={busy || !text.trim()}
            onPress={() => analyse(text)} />
        </Section>
      </FadeIn>

      {!!scam && (mode === "scam" || scam.level === "danger") && (
        <FadeIn>
          <Section title={`Scam check: ${scam.level === "danger" ? "Danger" : scam.level === "caution" ? "Be careful" : "Looks OK"} (${scam.score}/100)`}
            icon="shield-checkmark-outline">
            {scam.reasons.map((r) => (
              <Text key={r} style={[pg.body, { color: scamColor }]}>• {r}</Text>))}
            {scam.level === "danger" && <Text style={pg.body}>
              Do not pay, share OTPs, or install apps from this message.</Text>}
          </Section>
        </FadeIn>)}

      {!!candidates.length && (
        <Row>
          <Chip label="Select all" accessibilityLabel="Select all found parcels"
            onPress={() => setPicked(new Set(candidates
              .filter((c) => !tracked.has(normalizeTrackingId(c.trackingId)))
              .map((c) => c.trackingId)))} />
          <Chip label="Clear" accessibilityLabel="Clear selection"
            onPress={() => setPicked(new Set())} />
          <Text style={[pg.muted, { alignSelf: "center" }]}>
            {picked.size} of {candidates.length} selected</Text>
        </Row>)}
      {candidates.map((c, i) => (
        <FadeIn key={c.trackingId} delay={i * 70}>
          <Pressable disabled={tracked.has(normalizeTrackingId(c.trackingId))}
            onPress={() => setPicked((prev) => {
              const next = new Set(prev);
              if (next.has(c.trackingId)) next.delete(c.trackingId); else next.add(c.trackingId);
              return next;
            })} accessibilityRole="checkbox"
            accessibilityState={{ checked: picked.has(c.trackingId),
              disabled: tracked.has(normalizeTrackingId(c.trackingId)) }}
            accessibilityLabel={`${c.courier} ${c.trackingId}${tracked.has(normalizeTrackingId(c.trackingId)) ? ", already tracked" : ""}`}
            style={({ pressed }) => [s.candidate,
              tracked.has(normalizeTrackingId(c.trackingId)) && { opacity: 0.55 },
              pressed && { opacity: 0.75 }]}>
            <Ionicons name={tracked.has(normalizeTrackingId(c.trackingId))
                ? "checkmark-done-circle-outline"
                : picked.has(c.trackingId) ? "checkbox" : "square-outline"}
              size={24} color={colors.accentIcon} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={pg.strong}>{c.courier} · {c.trackingId}</Text>
              <Text style={pg.muted}>
                {[tracked.has(normalizeTrackingId(c.trackingId))
                    ? "Already tracked" : "",
                  c.store, c.codAmount ? `COD ${c.codAmount}` : "",
                  c.otp ? "OTP found → vault" : "", `${c.confidence}% match`]
                  .filter(Boolean).join(" · ")}
              </Text>
            </View>
          </Pressable>
        </FadeIn>))}
      {!!candidates.length && (
        <Btn label={`Add selected (${picked.size})`} icon="add-circle-outline"
          disabled={!picked.size} onPress={addPicked} />)}
    </ScrollView>
    <FloatingNotice text={msg} onClose={() => setMsg("")} />
    </>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    candidate: { flexDirection: "row", alignItems: "center", gap: SPACING.md, minHeight: 64,
      backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
      borderRadius: SPACING.radius, padding: SPACING.card },
  });
}
