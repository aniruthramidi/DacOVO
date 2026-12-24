import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { gmailLogout, gmailStart, gmailStatus, gmailSync, GmailStatus,
  trackingRefresh } from "@/lib/backend";
import { applyTracking, loadBlockedTrackingIds, loadParcels, mergeGmailParcel,
  normalizeTrackingId, parcelFromGmail, saveParcels, sortParcels } from "@/lib/parcels";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Gmail() {
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [busy, setBusy] = useState<"connect" | "sync" | "logout" | null>(null);
  const [msg, setMsg] = useState("");
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  const refresh = useCallback(async () => {
    const r = await gmailStatus();
    if (r.ok) setStatus(r.data);
  }, []);

  useEffect(() => {
    let alive = true;
    gmailStatus().then((r) => { if (alive && r.ok) setStatus(r.data); });
    // Re-check when the user returns from the Google sign-in browser.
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

  async function sync() {
    setBusy("sync"); setMsg("");
    const r = await gmailSync();
    if (!r.ok) { setBusy(null); setMsg(r.message); refresh(); return; }
    const existing = await loadParcels();
    const blocked = await loadBlockedTrackingIds();
    const byKey = new Map(existing.map((p) =>
      [normalizeTrackingId(p.trackingId), p]));
    let added = 0, updated = 0, skippedBlocked = 0;
    for (const g of r.data.parcels) {
      const key = normalizeTrackingId(g.tracking_id);
      // Removed/cleared parcels must never be re-imported from email.
      if (blocked.has(key)) { skippedBlocked += 1; continue; }
      const known = byKey.get(key);
      if (known) {
        // Same parcel: update order details/status, never duplicate.
        byKey.set(key, mergeGmailParcel(known, g));
        updated += 1;
      } else {
        byKey.set(key, parcelFromGmail(g));
        added += 1;
      }
    }
    if (added || updated) {
      let all = [...byKey.values()];
      // Fetch origin/current/destination cities from the shipping partner;
      // courier data overrides any email-derived fallback cities.
      all = await Promise.all(all.map(async (parcel) => {
        if (parcel.status === "delivered" && parcel.originCity
            && parcel.destinationCity && parcel.routePoints?.length) return parcel;
        const live = await trackingRefresh(parcel.trackingId, parcel.courier);
        return live.ok ? applyTracking(parcel, live.result) : parcel;
      }));
      await saveParcels(sortParcels(all));
    }
    setBusy(null);
    const skippedNote = r.data.skipped
      ? ` Skipped ${r.data.skipped} random/old email${r.data.skipped === 1 ? "" : "s"} ` +
        `(promos, confirmations, old deliveries).`
      : "";
    const blockedNote = skippedBlocked
      ? ` ${skippedBlocked} removed parcel${skippedBlocked === 1 ? " was" : "s were"} not re-added.`
      : "";
    setMsg((added || updated
      ? `${added ? `Added ${added} parcel${added === 1 ? "" : "s"}` : ""}` +
        `${added && updated ? ", " : ""}` +
        `${updated ? `updated order details on ${updated}` : ""} from Gmail ` +
        `(scanned ${r.data.scanned} shipping emails). Check Home.`
      : r.data.count
        ? "Already up to date - every parcel in your Gmail is already tracked."
        : `No parcels found in the last 45 days (scanned ${r.data.scanned} emails).`)
      + skippedNote + blockedNote);
    refresh();
  }

  async function disconnect() {
    setBusy("logout"); setMsg("");
    await gmailLogout();
    setBusy(null);
    setStatus((prev) => prev ? { ...prev, connected: false, email: null } : prev);
    setMsg("Gmail disconnected. Parcels already added stay in Trackly.");
    refresh();
  }

  const connected = status?.connected;
  const notConfigured = status && !status.configured;
  return (
    <ScrollView style={s.wrap}>
      <Text style={s.h}>Auto-add from Gmail</Text>
      <Text style={s.body}>Connect Gmail (read-only) and Trackly finds shipping emails from
        Amazon, Flipkart, Myntra, Meesho, Delhivery, Blue Dart, DTDC and Ekart, then adds each
        parcel automatically. We never send or delete mail.</Text>

      <View style={s.card}>
        <Text style={s.statusLabel}>
          {status === null ? "Checking connection…"
            : connected ? `Connected${status.email ? ` · ${status.email}` : ""}`
            : notConfigured ? "Gmail unavailable right now"
            : "Not connected"}
        </Text>
        <Text style={s.statusSub}>
          {connected
            ? "Tap Sync now to import parcels from the last 45 days of shipping emails."
            : notConfigured
              ? "Please try again later."
              : "1. Tap Connect Gmail\n2. Sign in with Google and allow read-only access\n3. Come back and tap Sync now"}
        </Text>
      </View>

      {connected ? (
        <>
          <Pressable style={s.btn} onPress={sync} disabled={busy !== null}>
            {busy === "sync"
              ? <ActivityIndicator color={colors.onAccent} />
              : <Text style={s.btnT}>Sync now</Text>}
          </Pressable>
          <Pressable style={s.btnGhost} onPress={disconnect} disabled={busy !== null}>
            <Text style={s.btnGhostT}>{busy === "logout" ? "Disconnecting…" : "Disconnect Gmail"}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable style={s.btn} onPress={connect} disabled={busy !== null}>
          {busy === "connect"
            ? <ActivityIndicator color={colors.onAccent} />
            : <Text style={s.btnT}>Connect Gmail</Text>}
        </Pressable>
      )}
      {!!msg && <Text style={s.msg}>{msg}</Text>}
      <Text style={s.note}>Read-only access. Trackly never sends or deletes
        your mail, and you can disconnect anytime.</Text>
    </ScrollView>
  );
}
function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg, padding: 20 },
  h: { color: c.text, fontSize: 26, fontWeight: "800" },
  body: { color: c.textSecondary, lineHeight: 22, marginTop: 12 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 20, marginTop: 20, gap: 8 },
  statusLabel: { color: c.accentIcon, fontSize: 16, fontWeight: "800" },
  statusSub: { color: c.text, fontSize: 15, lineHeight: 22 },
  btn: { backgroundColor: c.accent, borderRadius: 16, padding: 18, alignItems: "center", marginTop: 24 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  btnGhost: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 16, padding: 16, alignItems: "center", marginTop: 12 },
  btnGhostT: { color: c.text, fontWeight: "700", fontSize: 15 },
  msg: { color: c.accentIcon, marginTop: 16, lineHeight: 21 },
  note: { color: c.textMuted, marginTop: 20, lineHeight: 20, paddingBottom: 32 },
}); }
