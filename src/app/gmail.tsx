import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Image, Linking, Pressable, ScrollView,
  StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { gmailLogout, gmailStart, gmailStatus, gmailSync, GmailParcel,
  GmailStatus, trackingRefresh } from "@/lib/backend";
import { applyTracking, blockTrackingIds, displayItem, etaFor,
  isBadProductImage, loadBlockedTrackingIds, loadParcels, mergeGmailParcel,
  normalizeTrackingId, Parcel, parcelFromGmail, saveParcels, sortParcels,
  STATUS_LABEL } from "@/lib/parcels";
import { ThemeColors, useTheme } from "@/lib/theme";
import { FloatingNotice } from "@/components/ui";
import { decideGmailCandidate, gmailAutoStatus, gmailReviewQueue,
  setGmailAutoImport } from "@/lib/v14";
import { Alert } from "@/lib/alert";
import { useRouter } from "expo-router";

type Kind = "new" | "update" | "already";
interface Candidate { g: GmailParcel; kind: Kind; key: string }
const PENDING_KEY = "trackly.gmailPending.v1";
const HIGH_CONFIDENCE = 80;

function isUpdate(existing: Parcel, g: GmailParcel): boolean {
  const m = mergeGmailParcel(existing, g);
  const fields: (keyof Parcel)[] = ["status", "item", "courier", "store",
    "orderId", "seller", "quantity", "amount", "codAmount",
    "expectedDelivery", "productImageUrl", "originCity",
    "destinationCity", "currentCity"];
  return fields.some((f) => m[f] !== existing[f]);
}

async function classify(parcels: GmailParcel[]): Promise<Candidate[]> {
  const existing = await loadParcels();
  const blocked = await loadBlockedTrackingIds();
  const byKey = new Map(existing.map((p) => [normalizeTrackingId(p.trackingId), p]));
  const out: Candidate[] = [];
  for (const g of parcels) {
    const key = normalizeTrackingId(g.tracking_id);
    if (!key || blocked.has(key)) continue; // blocked: never shown again
    const known = byKey.get(key);
    out.push({ g, key, kind: !known ? "new" : isUpdate(known, g) ? "update" : "already" });
  }
  return out;
}

function defaultSelected(candidates: Candidate[]): Set<string> {
  // Pre-check only high-confidence active new orders and updates.
  // Delivered and lower-confidence orders wait for an explicit tick.
  return new Set(candidates.filter((c) =>
    c.kind === "update"
    || (c.kind === "new" && c.g.status !== "delivered"
      && (c.g.confidence ?? HIGH_CONFIDENCE) >= HIGH_CONFIDENCE),
  ).map((c) => c.key));
}

export default function Gmail() {
  const router = useRouter();
  const [showAlready, setShowAlready] = useState(false);
  const [addedMsg, setAddedMsg] = useState("");
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [busy, setBusy] = useState<"connect" | "sync" | "logout" | "add" | "skip" | null>(null);
  const [msg, setMsg] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [autoImport, setAutoImport] = useState<any>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  const refresh = useCallback(async () => {
    const r = await gmailStatus();
    if (r.ok) {
      setStatus(r.data);
      if (r.data.connected) {
        gmailAutoStatus().then(setAutoImport).catch(() => {});
      } else setAutoImport(null);
    } else setMsg(r.message);
  }, []);

  const persistPending = useCallback(async (cands: Candidate[], sel: Set<string>) => {
    try {
      if (!cands.length) await AsyncStorage.removeItem(PENDING_KEY);
      else await AsyncStorage.setItem(PENDING_KEY,
        JSON.stringify({ candidates: cands.map((c) => c.g), selected: [...sel] }));
    } catch { /* in-screen review still works */ }
  }, []);

  useEffect(() => {
    let alive = true;
    gmailStatus().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setStatus(r.data);
        if (r.data.connected) {
          gmailAutoStatus().then((x) => alive && setAutoImport(x))
            .catch(() => {});
        }
      }
      else { setStatus({ configured: false, connected: false, email: null, message: null });
        setMsg(r.message); }
    });
    // Restore an unfinished review (nothing was added yet).
    AsyncStorage.getItem(PENDING_KEY).then(async (raw) => {
      if (!alive || !raw) return;
      try {
        const saved = JSON.parse(raw) as { candidates: GmailParcel[]; selected: string[] };
        if (!Array.isArray(saved.candidates) || !saved.candidates.length) return;
        const cands = await classify(saved.candidates);
        if (!alive || !cands.length) return;
        const sel = new Set((saved.selected ?? []).filter((k) =>
          cands.some((c) => c.key === k && c.kind !== "already")));
        setCandidates(cands); setSelected(sel);
        setMsg("Review these orders from your last sync — nothing is added until you tap Add selected.");
      } catch { /* ignore corrupt pending review */ }
    }).catch(() => {});
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        gmailStatus().then((r) => { if (alive && r.ok) setStatus(r.data); });
      }
    });
    return () => { alive = false; sub.remove(); };
  }, []);

  async function connect() {
    setBusy("connect"); setMsg("");
    const r = await gmailStart();
    setBusy(null);
    if (r.ok && r.data.authUrl) {
      await Linking.openURL(r.data.authUrl);
      setMsg("Finish Google sign-in in the browser, then come back and tap Sync now.");
    } else if (!r.ok) setMsg(r.message);
  }

  async function loadQueuedReview() {
    setBusy("sync"); setMsg("");
    try {
      const queued = await gmailReviewQueue();
      const cands = await classify(queued);
      const sel = defaultSelected(cands);
      setCandidates(cands); setSelected(sel);
      await persistPending(cands, sel);
      setMsg(cands.length
        ? `${cands.length} order(s) from periodic Gmail import are waiting. Tick what you want — nothing is added until you tap Add selected.`
        : "No Gmail orders are waiting for review.");
      refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message
        : "Could not load the Gmail review queue.");
    } finally { setBusy(null); }
  }

  /** Fetch candidates only. NEVER saves parcels — the user reviews first. */
  async function sync() {
    setBusy("sync"); setMsg("");
    const r = await gmailSync();
    if (!r.ok) { setBusy(null); setMsg(r.message); refresh(); return; }
    const cands = await classify(r.data.parcels);
    const sel = defaultSelected(cands);
    setCandidates(cands); setSelected(sel);
    await persistPending(cands, sel);
    setBusy(null);
    const fresh = cands.filter((c) => c.kind === "new").length;
    const updates = cands.filter((c) => c.kind === "update").length;
    const skippedNote = r.data.skipped
      ? ` Skipped ${r.data.skipped} random/old email${r.data.skipped === 1 ? "" : "s"}.` : "";
    setMsg(cands.length
      ? `Found ${fresh} new order${fresh === 1 ? "" : "s"}` +
        `${updates ? ` and ${updates} update${updates === 1 ? "" : "s"}` : ""}. ` +
        `Tick what you want — nothing is added until you tap Add selected.` + skippedNote
      : `No new orders found in the last 45 days (scanned ${r.data.scanned} emails).` + skippedNote);
    refresh();
  }

  function toggle(c: Candidate) {
    if (c.kind === "already") return;
    const next = new Set(selected);
    if (next.has(c.key)) next.delete(c.key); else next.add(c.key);
    setSelected(next);
    persistPending(candidates, next);
  }

  function selectActive() {
    const next = new Set(candidates.filter((c) =>
      c.kind === "update" || (c.kind === "new" && c.g.status !== "delivered"))
      .map((c) => c.key));
    setSelected(next); persistPending(candidates, next);
  }

  function clearSelection() {
    const next = new Set<string>();
    setSelected(next); persistPending(candidates, next);
  }

  async function cancelReview() {
    // Unadded orders stay unblocked; next sync asks again.
    setCandidates([]); setSelected(new Set());
    await persistPending([], new Set());
    setMsg("Review cancelled. Nothing was added.");
  }

  const uncheckedNew = candidates.filter((c) => c.kind === "new" && !selected.has(c.key));

  async function skipUnchecked() {
    if (!uncheckedNew.length) return;
    setBusy("skip");
    await blockTrackingIds(uncheckedNew.map((c) => c.g.tracking_id));
    await Promise.all(uncheckedNew.map((c) =>
      decideGmailCandidate(c.g.tracking_id, "dismissed").catch(() => {})));
    const kept = candidates.filter((c) => !(c.kind === "new" && !selected.has(c.key)));
    setCandidates(kept);
    await persistPending(kept, selected);
    setBusy(null);
    setMsg(`Skipped ${uncheckedNew.length} order${uncheckedNew.length === 1 ? "" : "s"} — ` +
      "Dacovo won't ask about them again. You can still add one manually.");
  }

  async function addSelected() {
    const chosen = candidates.filter((c) => c.kind !== "already" && selected.has(c.key));
    if (!chosen.length) return;
    setBusy("add"); setMsg("");
    const existing = await loadParcels();
    const blocked = await loadBlockedTrackingIds();
    const byKey = new Map(existing.map((p) => [normalizeTrackingId(p.trackingId), p]));
    let added = 0, updated = 0;
    const appliedKeys: string[] = [];
    for (const c of chosen) {
      if (blocked.has(c.key)) continue;
      const known = byKey.get(c.key);
      if (known) { byKey.set(c.key, mergeGmailParcel(known, c.g)); updated += 1; }
      else { byKey.set(c.key, parcelFromGmail(c.g)); added += 1; }
      appliedKeys.push(c.key);
    }
    if (appliedKeys.length) {
      // Courier cities/route only for the orders the user just approved.
      const all = await Promise.all([...byKey.values()].map(async (parcel) => {
        if (!appliedKeys.includes(normalizeTrackingId(parcel.trackingId))) return parcel;
        if (parcel.status === "delivered" && parcel.originCity
            && parcel.destinationCity && parcel.routePoints?.length) return parcel;
        const live = await trackingRefresh(parcel.trackingId, parcel.courier);
        return live.ok ? applyTracking(parcel, live.result) : parcel;
      }));
      await saveParcels(sortParcels(all));
    }
    await Promise.all(appliedKeys.map((key) =>
      decideGmailCandidate(key, "approved").catch(() => {})));
    setCandidates([]); setSelected(new Set());
    await persistPending([], new Set());
    setBusy(null);
    setAddedMsg(`${added ? `Added ${added} order${added === 1 ? "" : "s"}` : ""}` +
      `${added && updated ? ", " : ""}` +
      `${updated ? `updated ${updated}` : ""}. Check Home.` +
      (uncheckedNew.length
        ? ` ${uncheckedNew.length} unticked order${uncheckedNew.length === 1 ? " was" : "s were"} not added.`
        : ""));
  }

  function confirmDisconnect() {
    Alert.alert("Disconnect Gmail?",
      "Dacovo will stop reading shipping emails. Parcels already added stay.",
      [{ text: "Cancel", style: "cancel" },
       { text: "Disconnect", style: "destructive",
         onPress: () => disconnect() }]);
  }
  async function disconnect() {
    setBusy("logout"); setMsg("");
    await gmailLogout();
    setBusy(null);
    setStatus((prev) => prev ? { ...prev, connected: false, email: null } : prev);
    setMsg("Gmail disconnected. Parcels already added stay in Dacovo.");
    refresh();
  }

  const connected = status?.connected;
  const notConfigured = status && !status.configured;
  const selectedCount = candidates.filter((c) =>
    c.kind !== "already" && selected.has(c.key)).length;
  const sections: { title: string; kind: Kind }[] = [
    { title: "New orders", kind: "new" },
    { title: "Updates to tracked orders", kind: "update" },
    { title: "Already added", kind: "already" },
  ];

  function renderCandidate(c: Candidate) {
    const g = c.g;
    const checked = selected.has(c.key);
    const disabled = c.kind === "already";
    const image = !isBadProductImage(g.product_image_url) ? g.product_image_url : null;
    const eta = etaFor(parcelFromGmail(g));
    return (
      <Pressable key={c.key} onPress={() => toggle(c)} disabled={disabled || busy !== null}
        style={[s.cand, disabled && s.candDisabled]}
        accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
        accessibilityLabel={`${displayItem(g.item, g.store, g.courier)}, ${g.courier}, ${STATUS_LABEL[g.status]}`}>
        <Ionicons name={disabled ? "checkmark-done-circle-outline"
            : checked ? "checkbox" : "square-outline"}
          size={26} color={checked && !disabled ? colors.accentIcon : colors.placeholder} />
        {image
          ? <Image source={{ uri: image }} style={s.thumb} />
          : <View style={[s.thumb, s.thumbFallback]}>
              <Ionicons name="cube-outline" size={22} color={colors.accentIcon} />
            </View>}
        <View style={{ flex: 1 }}>
          <Text style={s.candItem} numberOfLines={2}>
            {displayItem(g.item, g.store, g.courier)}</Text>
          <Text style={s.candSub}>
            {[g.store, g.courier].filter(Boolean).join(" · ")}</Text>
          <Text style={s.candSub}>{g.tracking_id}</Text>
          <Text style={s.candMeta}>
            {disabled ? "Already added"
              : `${STATUS_LABEL[g.status]} · ${eta}` +
                (c.kind === "new" && g.status !== "delivered"
                  && (g.confidence ?? HIGH_CONFIDENCE) < HIGH_CONFIDENCE
                  ? " · check this one" : "")}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (<>
    <ScrollView style={s.wrap} contentContainerStyle={{ padding: 20, paddingBottom: 128, width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <Text style={[s.body, { marginTop: 0 }]}>Connect Gmail (read-only) and Dacovo finds shipping emails from
        Amazon, Flipkart, Myntra, Meesho, Delhivery, Blue Dart, DTDC and Ekart.
        You review every order first — nothing is added without your OK.
        We never send or delete mail.</Text>

      <View style={s.card}>
        <Text style={s.statusLabel} numberOfLines={2}>
          {status === null ? "Checking connection…"
            : connected ? `Connected${status.email ? ` · ${status.email}` : ""}`
            : notConfigured ? "Gmail unavailable right now"
            : "Not connected"}
        </Text>
        <Text style={s.statusSub}>
          {connected
            ? "Tap Sync now to see orders from the last 45 days, then choose which to add."
            : notConfigured
              ? "Please try again later."
              : "1. Tap Connect Gmail\n2. Sign in with Google and allow read-only access\n3. Come back and tap Sync now"}
        </Text>
      </View>

      {connected ? (
        <>
          <Pressable style={s.btn} onPress={sync} disabled={busy !== null}
            accessibilityRole="button" accessibilityLabel="Sync Gmail now">
            {busy === "sync"
              ? <ActivityIndicator color={colors.onAccent} />
              : <Text style={s.btnT}>{candidates.length ? "Sync again" : "Sync now"}</Text>}
          </Pressable>
          <Pressable style={[s.btnGhost, busy !== null && { opacity: 0.5 }]}
            onPress={async () => {
              try {
                const next = await setGmailAutoImport(!autoImport?.enabled);
                setAutoImport(next);
                setMsg(next.enabled
                  ? `Periodic Gmail import on. Dacovo checks every ${next.intervalHours} hours and queues orders for your review — never auto-adds.${next.cronConfigured ? "" : " Server cron still needs CRON_SECRET + scheduler setup."}`
                  : "Periodic Gmail import off. Manual Sync still works.");
              } catch (e) {
                setMsg(e instanceof Error ? e.message
                  : "Could not change Gmail auto-import.");
              }
            }} disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Toggle periodic Gmail auto-import"
            accessibilityState={{ disabled: busy !== null,
              selected: !!autoImport?.enabled }}>
            <Text style={s.btnGhostT}>
              {autoImport?.enabled
                ? `Auto-import on · ${autoImport.pendingReview ?? 0} waiting — turn off`
                : "Turn on periodic auto-import (review first)"}
            </Text>
          </Pressable>
          {!!autoImport?.pendingReview && !candidates.length && (
            <Pressable style={[s.btnGhost, busy !== null && { opacity: 0.5 }]}
              onPress={loadQueuedReview} disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel="Review queued Gmail orders">
              <Text style={s.btnGhostT}>
                Review {autoImport.pendingReview} queued order(s)
              </Text>
            </Pressable>
          )}
          <Pressable style={[s.btnGhost, busy !== null && { opacity: 0.5 }]}
            onPress={confirmDisconnect} disabled={busy !== null}
            accessibilityRole="button" accessibilityLabel="Disconnect Gmail"
            accessibilityState={{ disabled: busy !== null, busy: busy === "logout" }}>
            <Text style={s.btnGhostT}>{busy === "logout" ? "Disconnecting…" : "Disconnect Gmail"}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable style={[s.btn, notConfigured && s.btnDisabled]}
          onPress={connect} disabled={busy !== null || !!notConfigured}
          accessibilityRole="button" accessibilityLabel="Connect Gmail"
          accessibilityState={{ disabled: busy !== null || !!notConfigured }}>
          {busy === "connect"
            ? <ActivityIndicator color={colors.onAccent} />
            : <Text style={s.btnT}>Connect Gmail</Text>}
        </Pressable>
      )}

      {!!candidates.length && (
        <View style={s.review}>
          <Text style={s.reviewH}>Review before adding</Text>
          <Text style={s.reviewSub}>
            {candidates.filter((c) => c.kind === "new").length} new ·{" "}
            {candidates.filter((c) => c.kind === "update").length} updates ·{" "}
            {selectedCount} selected</Text>
          <View style={s.reviewActions}>
            <Pressable style={s.chip} onPress={selectActive} disabled={busy !== null}
              accessibilityRole="button" accessibilityLabel="Select active orders">
              <Text style={s.chipT}>Select all active</Text>
            </Pressable>
            <Pressable style={s.chip} onPress={clearSelection} disabled={busy !== null}
              accessibilityRole="button" accessibilityLabel="Clear selection">
              <Text style={s.chipT}>Clear</Text>
            </Pressable>
            <Pressable style={s.chip} onPress={cancelReview} disabled={busy !== null}
              accessibilityRole="button" accessibilityLabel="Cancel review">
              <Text style={s.chipT}>Cancel</Text>
            </Pressable>
          </View>
          {sections.map(({ title, kind }) => {
            const rows = candidates.filter((c) => c.kind === kind);
            if (!rows.length) return null;
            if (kind === "already" && !showAlready) return (
              <Pressable key={kind} onPress={() => setShowAlready(true)}
                accessibilityRole="button"
                accessibilityLabel={`Show ${rows.length} already added orders`}
                style={{ minHeight: 48, justifyContent: "center" }}>
                <Text style={s.sectionH}>{title} ({rows.length}) · Show</Text>
              </Pressable>);
            return (
              <View key={kind}>
                <Text style={s.sectionH}>{title} ({rows.length})</Text>
                {rows.map(renderCandidate)}
              </View>
            );
          })}
          <Pressable style={[s.btn, (!selectedCount || busy !== null) && s.btnDisabled]}
            onPress={addSelected} disabled={!selectedCount || busy !== null}
            accessibilityRole="button"
            accessibilityLabel={`Add selected ${selectedCount} orders`}
            accessibilityState={{ disabled: !selectedCount || busy !== null, busy: busy === "add" }}>
            {busy === "add"
              ? <ActivityIndicator color={colors.onAccent} />
              : <Text style={s.btnT}>Add selected ({selectedCount})</Text>}
          </Pressable>
          {!!uncheckedNew.length && (
            <Pressable style={[s.btnGhost, busy !== null && { opacity: 0.5 }]}
              onPress={() => Alert.alert(
                `Skip ${uncheckedNew.length} order(s)?`,
                "Dacovo won't ask about them again. You can still add one manually.",
                [{ text: "Cancel", style: "cancel" },
                 { text: "Skip", style: "destructive",
                   onPress: () => skipUnchecked() }])}
              disabled={busy !== null}
              accessibilityRole="button" accessibilityLabel="Skip unticked orders and do not ask again">
              <Text style={s.btnGhostT}>
                {busy === "skip" ? "Skipping…"
                  : `Skip these (${uncheckedNew.length}) — don't ask again`}</Text>
            </Pressable>
          )}
        </View>
      )}
      <Text style={s.note}>Read-only access. Dacovo never sends or deletes
        your mail, and you can disconnect anytime.</Text>
    </ScrollView>
    <FloatingNotice text={addedMsg} actionLabel="View parcels"
      onAction={() => { setAddedMsg(""); router.navigate("/"); }}
      onClose={() => setAddedMsg("")} />
    {!addedMsg && <FloatingNotice text={msg} onClose={() => setMsg("")} />}
    </>
  );
}
function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  h: { color: c.text, fontSize: 26, fontWeight: "800" },
  body: { color: c.textSecondary, lineHeight: 22, marginTop: 12 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 20, marginTop: 20, gap: 8 },
  statusLabel: { color: c.accentIcon, fontSize: 16, fontWeight: "800" },
  statusSub: { color: c.text, fontSize: 15, lineHeight: 22 },
  btn: { backgroundColor: c.accent, borderRadius: 16, padding: 18, minHeight: 56, justifyContent: "center", alignItems: "center", marginTop: 24 },
  btnDisabled: { opacity: 0.4 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  btnGhost: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 16, padding: 16, minHeight: 52, justifyContent: "center", alignItems: "center", marginTop: 12 },
  btnGhostT: { color: c.text, fontWeight: "700", fontSize: 15 },
  msg: { color: c.accentIcon, marginTop: 16, lineHeight: 21 },
  note: { color: c.textMuted, marginTop: 20, lineHeight: 20 },
  review: { marginTop: 28 },
  reviewH: { color: c.text, fontSize: 20, fontWeight: "800" },
  reviewSub: { color: c.textMuted, marginTop: 4 },
  reviewActions: { flexDirection: "row", gap: 8, marginTop: 14, flexWrap: "wrap" },
  chip: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 999,
    paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  chipT: { color: c.text, fontWeight: "700", fontSize: 13 },
  sectionH: { color: c.text, fontWeight: "800", fontSize: 15, marginTop: 20, marginBottom: 8 },
  cand: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 76,
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 16, padding: 14, marginBottom: 10 },
  candDisabled: { opacity: 0.55 },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  thumbFallback: { backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center" },
  candItem: { color: c.text, fontWeight: "700", fontSize: 15 },
  candSub: { color: c.textMuted, fontSize: 13, marginTop: 2 },
  candMeta: { color: c.accentIcon, fontSize: 13, fontWeight: "700", marginTop: 4 },
}); }
