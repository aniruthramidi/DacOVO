import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  Address, codParcels, codTotal, compareCouriers, courierRatingSummary,
  deliveryCalendar, FamilyMember, LANG_LABEL, Lang, loadAddresses, loadFamily,
  loadLang, loadOtps, loadPickups, loadPremium, loadPriceWatch, loadRatings,
  maskOtp, otpVaultWarning, OtpEntry, PickupRequest, pincodeServiceability, premiumActive,
  PremiumState, PriceWatch, Rating, returnParcel, saveAddresses, saveFamily,
  saveLang, saveOtps, savePickups, savePremium, savePriceWatch, saveRatings,
  shareLink, SHARE_LINK_WARNING, t, uid, widgetSnapshot,
} from "@/lib/features";
import { etaFor, loadParcels, Parcel, saveParcels, STATUS_LABEL } from "@/lib/parcels";
import { SPACING, ThemeColors, useTheme } from "@/lib/theme";
import { Btn, Chip, EmptyState, FadeIn, Field, FloatingNotice, Notice, pageStyle, Row, Section } from "@/components/ui";
import { CityField } from "@/components/CityField";
import { Alert } from "@/lib/alert";
import { shippingEstimate } from "@/lib/backend";

export type FeatureArea = "shipping" | "family" | "delivery" | "utilities";
const AREA_SECTIONS: Record<FeatureArea, number[]> = {
  delivery: [1, 4, 5, 6], family: [2, 3, 7],
  shipping: [9, 10], utilities: [8, 11, 12, 13],
};
const AREA_COPY: Record<FeatureArea, [string, string]> = {
  shipping: ["Shipping", "Live rates, compare couriers, pincode serviceability and pickup drafts."],
  family: ["Family & sharing", "Share tracking links, household members and saved addresses."],
  delivery: ["Delivery", "COD reminders, delivery calendar, price watch, returns and courier ratings."],
  utilities: ["Utilities", "OTP vault, language, widget preview and Premium."],
};
export default function Tools({ area = "utilities" }: { area?: FeatureArea }) {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [family, setFamily] = useState<FamilyMember[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [otps, setOtps] = useState<OtpEntry[]>([]);
  const [showOtp, setShowOtp] = useState<Record<string, boolean>>({});
  const [premium, setPremium] = useState<PremiumState>({ plan: "free" });
  const [lang, setLang] = useState<Lang>("en");
  const [pickups, setPickups] = useState<PickupRequest[]>([]);
  const [watch, setWatch] = useState<PriceWatch[]>([]);
  // forms
  const [famName, setFamName] = useState(""); const [famRel, setFamRel] = useState("");
  const [addr, setAddr] = useState({ label: "Home", name: "", phone: "", line: "", city: "", pincode: "" });
  const [pin, setPin] = useState(""); const [pinFrom, setPinFrom] = useState(""); const [pinLive, setPinLive] = useState<string>(""); const [pinResult, setPinResult] = useState<ReturnType<typeof pincodeServiceability>>(null);
  const [pick, setPick] = useState({ from: "", to: "", weight: "1" });
  const [compare, setCompare] = useState<ReturnType<typeof compareCouriers> | null>(null);
  const [returnId, setReturnId] = useState("");
  const [otpForm, setOtpForm] = useState({ label: "", code: "" });
  const [watchForm, setWatchForm] = useState({ item: "", current: "", target: "" });
  const [msg, setMsg] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, f, a, r, o, pr, l, pk, w] = await Promise.all([
      loadParcels(), loadFamily(), loadAddresses(), loadRatings(), loadOtps(),
      loadPremium(), loadLang(), loadPickups(), loadPriceWatch()]);
    setParcels(p); setFamily(f); setAddresses(a); setRatings(r); setOtps(o);
    setPremium(pr); setLang(l); setPickups(pk); setWatch(w);
    setLoaded(true);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const active = parcels.filter((p) => p.status !== "delivered");
  const delivered = parcels.filter((p) => p.status === "delivered");
  const calendar = deliveryCalendar(parcels);
  const ratingSummary = courierRatingSummary(ratings, parcels);
  const widget = widgetSnapshot(parcels);
  const isPremium = premiumActive(premium);

  async function share(p: Parcel) {
    const link = shareLink(p);
    try { await Share.share({ title: "Dacovo parcel",
      message: `${p.item} (${p.courier}) — ${STATUS_LABEL[p.status]}, ${etaFor(p)}\n${link}` }); }
    catch { setMsg(link); }
  }
  async function rate(p: Parcel, stars: number) {
    // Re-rating replaces the old rating instead of inflating the summary.
    const next = [{ courier: p.courier, stars, note: "", at: new Date().toISOString(),
      trackingId: p.trackingId },
      ...ratings.filter((r) => r.trackingId !== p.trackingId)];
    setRatings(next); await saveRatings(next);
    setMsg(`Rated ${p.courier} ${stars}★. Thanks — this builds real courier ratings.`);
  }
  async function addReturn(p: Parcel) {
    if (!returnId.trim()) { setMsg("Enter the return AWB / tracking ID first."); return; }
    if (parcels.some((x) => x.trackingId.toUpperCase()
        === returnId.trim().toUpperCase())) {
      setMsg("That return ID is already tracked."); return;
    }
    const next = [returnParcel(p, returnId), ...parcels];
    setParcels(next); await saveParcels(next); setReturnId("");
    setMsg(`Return tracking added for ${p.item}.`);
  }
  async function runCompare(bookPickup: boolean) {
    if (!pick.from.trim() || !pick.to.trim()) {
      setMsg("Enter from and to — pincode or city."); return;
    }
    if (!(Number(pick.weight) > 0) || Number(pick.weight) > 100) {
      setMsg("Weight must be 0.1–100 kg."); return;
    }
    setBusy(true);
    try {
      const input = { origin: pick.from, destination: pick.to,
        weightKg: Number(pick.weight) || 1, parcelType: "standard" as const, cod: false };
      const est = (await shippingEstimate(input)) ?? compareCouriers(input);
      setCompare(est); setMsg("");
      if (bookPickup && est.results[0]) {
        const req: PickupRequest = { id: uid(), from: pick.from, to: pick.to,
          weightKg: Number(pick.weight) || 1, courier: est.results[0].courier,
          estimate: est.results[0].priceLow === est.results[0].priceHigh ? `₹${est.results[0].priceLow} (${est.source === "live" ? "live rate" : "estimate"})` : `₹${est.results[0].priceLow}–₹${est.results[0].priceHigh}`,
          at: new Date().toISOString(), status: "draft" };
        const next = [req, ...pickups]; setPickups(next); savePickups(next);
        setMsg("Pickup request saved as draft with " + (est.source === "live" ? "live Shiprocket rate" : "estimate") + ". Booking itself is not placed yet — no fake booking was made.");
      }
    } catch (e) { setMsg(e instanceof Error ? e.message : "Check places."); }
    finally { setBusy(false); }
  }

  const confirmRemove = (what: string, fn: () => void) =>
    Alert.alert(`Remove ${what}?`, "This cannot be undone.",
      [{ text: "Cancel", style: "cancel" },
       { text: "Remove", style: "destructive", onPress: fn }]);
  const wrap = (node: React.ReactNode, i = 0) =>
    AREA_SECTIONS[area].includes(i)
      ? <FadeIn key={i} delay={AREA_SECTIONS[area].indexOf(i) * 50}>{node}</FadeIn> : null;

  return (<>
    <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
      keyboardShouldPersistTaps="handled">
      <FadeIn>
        <Text style={pg.muted}>{AREA_COPY[area][1]}</Text>
        {area === "shipping" && (<View style={{ marginTop: 12 }}><Btn ghost icon="calculator-outline" label="Shipping estimator" onPress={() => router.push("/estimate")} /></View>)}
        {!loaded && <Text style={[pg.muted, { marginTop: 12 }]} accessibilityLiveRegion="polite">Loading…</Text>}
      </FadeIn>

      {wrap(<Section title="COD reminder" icon="cash-outline"
        sub={codParcels(parcels).length
          ? `${t("keepReady", lang)} ₹${codTotal(parcels).toLocaleString("en-IN")} total`
          : "No cash-on-delivery parcels right now."}>
        {codParcels(parcels).map((p) => (
          <Text key={p.id} style={pg.body}>• {p.item} — <Text style={pg.strong}>{p.codAmount}</Text> · {etaFor(p)}</Text>))}
      </Section>, 1)}

      {wrap(<Section title="Share tracking link" icon="share-social-outline"
        sub="Anyone with the link sees status — no app or account needed.">
        <Notice text={SHARE_LINK_WARNING} />
        {loaded && active.length === 0 && <EmptyState icon="cube-outline" title="No active parcels" sub="Add a parcel first, then share its tracking link." />}
        {(showAll ? active : active.slice(0, 5)).map((p) => (
          <Row key={p.id}>
            <Text style={[pg.body, { flex: 1 }]}>{p.item} · {STATUS_LABEL[p.status]}</Text>
            <Chip label="Share link" accessibilityLabel={`Share tracking link for ${p.item}`} onPress={() => share(p)} />
          </Row>))}
      </Section>, 2)}

      {wrap(<Section title="Family sharing" icon="people-outline"
        sub="Household members you track parcels for. Assign from a parcel's tools here.">
        {loaded && family.length === 0 && <EmptyState icon="people-outline" title="No family members yet" sub="Add someone you track parcels for." />}
        {family.map((f) => (
          <Row key={f.id}>
            <Text style={[pg.body, { flex: 1 }]}>{f.name}{f.relation ? ` · ${f.relation}` : ""} — {parcels.filter((p) => p.familyMember === f.name).length} parcel(s)</Text>
            <Chip label="Remove" accessibilityLabel={`Remove family member ${f.name}`}
              onPress={() => confirmRemove(f.name, async () => {
              const next = family.filter((x) => x.id !== f.id);
              setFamily(next); await saveFamily(next);
              setMsg(`Removed ${f.name}.`); })} />
          </Row>))}
        <Field label="Name" value={famName} onChangeText={setFamName} placeholder="e.g. Amma" />
        <Field label="Relation (optional)" value={famRel} onChangeText={setFamRel} placeholder="Mother" />
        <Btn label="Add family member" icon="person-add-outline" disabled={!famName.trim()}
          onPress={async () => {
            if (family.some((f) => f.name.toLowerCase()
                === famName.trim().toLowerCase())) {
              setMsg(`${famName.trim()} is already added.`); return;
            }
            const next = [...family, { id: uid(), name: famName.trim(), relation: famRel.trim() }];
            setFamily(next); await saveFamily(next);
            setMsg(`Added ${famName.trim()}.`);
            setFamName(""); setFamRel(""); }} />
        {!!family.length && (showAll ? active : active.slice(0, 3)).map((p) => (
          <View key={p.id} style={{ gap: SPACING.sm }}>
            <Text style={pg.muted}>{p.item}{p.familyMember ? ` → ${p.familyMember}` : ""}</Text>
            <Row>{family.map((f) => (
              <Chip key={f.id} label={f.name} accessibilityLabel={`Assign ${p.item} to ${f.name}`} on={p.familyMember === f.name}
                onPress={async () => {
                  const next = parcels.map((x) => x.id === p.id
                    ? { ...x, familyMember: f.name } : x);
                  setParcels(next); await saveParcels(next);
                  setMsg(`${p.item} assigned to ${f.name}.`); }} />))}</Row>
          </View>))}
      </Section>, 3)}

      {wrap(<Section title="Delivery calendar + price watch" icon="calendar-outline"
        sub="Next 7 days from courier ETAs. Price watch alerts when you update a lower price.">
        {calendar.filter((d) => d.parcels.length).map((d) => (
          <Text key={d.date.toISOString()} style={pg.body}>
            <Text style={pg.strong}>{d.label}</Text>
            {` — ${d.parcels.map((p) => p.item).join(", ")}`}
          </Text>))}
        {calendar.every((d) => !d.parcels.length)
          ? <Text style={pg.body}>Nothing due in the next 7 days.</Text>
          : <Text style={pg.muted}>Other days: nothing due.</Text>}
        {watch.map((w) => (
          <Row key={w.id}>
            <Text style={[pg.body, { flex: 1 }]}>{w.item}: ₹{w.current} → target ₹{w.target}
              {w.current <= w.target ? " · price dropped" : ""}</Text>
            <Chip label="Remove" accessibilityLabel={`Remove price watch for ${w.item}`}
              onPress={() => confirmRemove(`price watch for ${w.item}`, async () => {
              const next = watch.filter((x) => x.id !== w.id);
              setWatch(next); await savePriceWatch(next);
              setMsg(`Stopped watching ${w.item}.`); })} />
          </Row>))}
        <Field label="Item" value={watchForm.item}
          onChangeText={(v) => setWatchForm({ ...watchForm, item: v })} placeholder="Shoes" />
        <Row>
          <View style={{ flex: 1 }}><Field label="Current ₹" keyboardType="numeric"
            value={watchForm.current}
            onChangeText={(v) => setWatchForm({ ...watchForm, current: v })} placeholder="1999" /></View>
          <View style={{ flex: 1 }}><Field label="Target ₹" keyboardType="numeric"
            value={watchForm.target}
            onChangeText={(v) => setWatchForm({ ...watchForm, target: v })} placeholder="1499" /></View>
        </Row>
        <Btn label="Watch price" ghost icon="pricetag-outline"
          disabled={!watchForm.item.trim()}
          onPress={async () => {
            if (!(Number(watchForm.current) > 0)
                || !(Number(watchForm.target) > 0)) {
              setMsg("Enter current and target prices above ₹0."); return;
            }
            const next = [{ id: uid(), item: watchForm.item.trim(),
              current: Number(watchForm.current) || 0,
              target: Number(watchForm.target), at: new Date().toISOString() }, ...watch];
            setWatch(next); await savePriceWatch(next);
            setMsg(`Watching ${watchForm.item.trim()} — target ₹${watchForm.target}.`);
            setWatchForm({ item: "", current: "", target: "" }); }} />
      </Section>, 4)}

      {wrap(<Section title="Returns" icon="return-down-back-outline"
        sub="Track a return pickup against a delivered order.">
        <Field label="Return AWB / tracking ID" value={returnId} onChangeText={setReturnId}
          placeholder="Return tracking ID" autoCapitalize="characters" />
        {loaded && delivered.length === 0 && <EmptyState icon="return-down-back-outline" title="No delivered parcels yet" sub="Returns appear here after a delivery." />}
        {(showAll ? delivered : delivered.slice(0, 5)).map((p) => (
          <Row key={p.id}>
            <Text style={[pg.body, { flex: 1 }]}>{p.item}</Text>
            <Chip label="Track return" accessibilityLabel={`Track return for ${p.item}`} onPress={() => addReturn(p)} />
          </Row>))}
        {parcels.filter((p) => p.isReturn).map((p) => (
          <Text key={p.id} style={pg.body}>↩ {p.item} · {p.trackingId} · {STATUS_LABEL[p.status]}</Text>))}
      </Section>, 5)}

      {wrap(<Section title="Courier rating + delay report" icon="star-outline"
        sub="Rate delivered parcels; summary is from your real history.">
        {loaded && delivered.length === 0 && <EmptyState icon="star-outline" title="Nothing to rate yet" sub="Delivered parcels can be rated here." />}
        {delivered.slice(0, 5).map((p) => {
          const mine = ratings.find((r) => r.trackingId === p.trackingId)?.stars ?? 0;
          return (
          <View key={p.id} style={{ gap: SPACING.xs }}>
            <Text style={pg.body}>{p.item} · {p.courier}{mine ? ` · you rated ${mine}★` : ""}</Text>
            <Row>{[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => rate(p, n)}
                accessibilityRole="button"
                accessibilityState={{ selected: mine === n }}
                accessibilityLabel={`Rate ${p.courier} ${n} stars`}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={n <= mine ? "star" : "star-outline"} size={26}
                  color={n <= mine ? colors.accentIcon : colors.placeholder} />
              </Pressable>))}</Row>
          </View>); })}
        {ratingSummary.map((r) => (
          <Text key={r.courier} style={pg.body}>{r.courier}: {r.avg ? `${r.avg}★ (${r.count})` : "not rated"} · {r.delivered} delivered · {r.active} active</Text>))}
      </Section>, 6)}

      {wrap(<Section title="Address book" icon="book-outline"
        sub="Saved on this device for pickup/sharing.">
        {loaded && addresses.length === 0 && <EmptyState icon="book-outline" title="No saved addresses" sub="Save one for pickup and sharing." />}
        {addresses.map((a) => (
          <Row key={a.id}>
            <Text style={[pg.body, { flex: 1 }]}>{a.label} — {a.name}, {a.line}, {a.city} {a.pincode}</Text>
            <Chip label="Remove" accessibilityLabel={`Remove address ${a.label}`}
              onPress={() => confirmRemove(`address ${a.label}`, async () => {
              const next = addresses.filter((x) => x.id !== a.id);
              setAddresses(next); await saveAddresses(next);
              setMsg(`Removed address ${a.label}.`); })} />
          </Row>))}
        <Field label="Label" value={addr.label}
          onChangeText={(v) => setAddr({ ...addr, label: v })} placeholder="Home" />
        <Field label="Name" value={addr.name}
          onChangeText={(v) => setAddr({ ...addr, name: v })} placeholder="Full name" />
        <Field label="Phone" value={addr.phone} keyboardType="phone-pad"
          onChangeText={(v) => setAddr({ ...addr, phone: v })} placeholder="98765 43210" />
        <Field label="Address" value={addr.line}
          onChangeText={(v) => setAddr({ ...addr, line: v })} placeholder="Flat, street, area" />
        <Row>
          <View style={{ flex: 1 }}><CityField label="City" value={addr.city}
            onChangeText={(v) => setAddr({ ...addr, city: v })}
            onSelect={(c) => setAddr({ ...addr, city: c.name,
              pincode: addr.pincode || c.pin || "" })}
            placeholder="Hyderabad" /></View>
          <View style={{ flex: 1 }}><Field label="Pincode" keyboardType="numeric" maxLength={6}
            value={addr.pincode}
            onChangeText={(v) => setAddr({ ...addr, pincode: v })} placeholder="500001" /></View>
        </Row>
        <Btn label="Save address" icon="bookmark-outline"
          disabled={!addr.name.trim() || !addr.line.trim()}
          onPress={async () => {
            if (!addr.city.trim() || !/^[1-9]\d{5}$/.test(addr.pincode.trim())) {
              setMsg("Add city and a 6-digit pincode."); return;
            }
            const digits = addr.phone.replace(/\D/g, "");
            if (addr.phone && (digits.length < 10 || digits.length > 13)) {
              setMsg("Phone number looks wrong — check it."); return;
            }
            const next = [...addresses, { id: uid(), ...addr,
              label: addr.label.trim() || "Home" }];
            setAddresses(next); await saveAddresses(next);
            setMsg(`Saved address ${addr.label.trim() || "Home"}.`);
            setAddr({ label: "Home", name: "", phone: "", line: "", city: "", pincode: "" }); }} />
      </Section>, 7)}

      {wrap(<Section title="OTP vault" icon="key-outline"
        sub="Delivery OTPs, masked. Secure storage on native, encrypted on web; never share an OTP with a caller.">
        {!!otpVaultWarning() && <Notice text={otpVaultWarning()!} />}
        {loaded && otps.length === 0 && <EmptyState icon="key-outline" title="No OTPs saved" sub="Delivery OTPs from imports land here, masked." />}
        {otps.map((o) => (
          <Row key={o.id}>
            <Text style={[pg.body, { flex: 1 }]}>{o.label}: <Text style={pg.strong}>{maskOtp(o.code, !!showOtp[o.id])}</Text></Text>
            <Chip label={showOtp[o.id] ? "Hide" : "Show"}
              accessibilityLabel={`${showOtp[o.id] ? "Hide" : "Show"} OTP ${o.label}`}
              onPress={() => {
                const next = !showOtp[o.id];
                setShowOtp({ ...showOtp, [o.id]: next });
                if (next) setTimeout(() =>
                  setShowOtp((cur) => ({ ...cur, [o.id]: false })), 15000);
              }} />
            <Chip label="Delete" accessibilityLabel={`Delete OTP ${o.label}`}
              onPress={() => confirmRemove(`OTP ${o.label}`, async () => {
              const next = otps.filter((x) => x.id !== o.id);
              try { await saveOtps(next); setOtps(next);
                setMsg(`Deleted OTP ${o.label}.`); }
              catch (e) { setMsg(e instanceof Error ? e.message : "Could not update OTP vault."); } })} />
          </Row>))}
        <Field label="Label" value={otpForm.label}
          onChangeText={(v) => setOtpForm({ ...otpForm, label: v })} placeholder="Amazon delivery" />
        <Field label="OTP" value={otpForm.code} keyboardType="numeric" maxLength={8}
          onChangeText={(v) => setOtpForm({ ...otpForm, code: v.replace(/\D/g, "") })} placeholder="4821" />
        <Btn label="Save OTP" ghost icon="lock-closed-outline"
          disabled={!otpForm.code.trim()}
          onPress={async () => {
            const next = [{ id: uid(), label: otpForm.label.trim() || "Delivery OTP",
              code: otpForm.code.trim(), at: new Date().toISOString() }, ...otps];
            try {
              await saveOtps(next); setOtps(next);
              setMsg("OTP saved to vault.");
              setOtpForm({ label: "", code: "" });
            } catch (e) {
              setMsg(e instanceof Error ? e.message : "OTP was not saved.");
            } }} />
      </Section>, 8)}

      {wrap(<Section title="Pincode serviceability" icon="location-outline">
        <CityField label="From pincode or city (for live check)" fill="pin"
          value={pinFrom}
          onChangeText={(v) => { setPinFrom(v); setPinResult(null); setPinLive(""); }}
          placeholder="500001 or Hyderabad" />
        <CityField label="To pincode or city" fill="pin"
          value={pin}
          onChangeText={(v) => { setPin(v); setPinResult(null); setPinLive(""); }}
          placeholder="560001 or Bengaluru" />
        <Btn label={busy ? "Checking…" : "Check serviceability"} icon="search-outline"
          busy={busy} disabled={!pin.trim()}
          onPress={async () => {
            if (!/^[1-9]\d{5}$/.test(pin.trim())) {
              setMsg("Enter a 6-digit pincode, or type a city and tap its suggestion.");
              return;
            }
            setBusy(true);
            setPinResult(pincodeServiceability(pin)); setPinLive("");
            if (/^[1-9]\d{5}$/.test(pinFrom.trim())) {
              const live = await shippingEstimate({ origin: pinFrom.trim(),
                destination: pin.trim(), weightKg: 1,
                parcelType: "standard", cod: false });
              if (live?.source === "live") setPinLive(
                "Live Shiprocket: " + live.results.slice(0, 5).map((r) =>
                  `${r.courier} ₹${r.priceLow} · ${r.daysLow}–${r.daysHigh}d${r.cod ? " · COD" : ""}`).join("\n"));
              else setPinLive("Live check unavailable — showing indicative zone serviceability below.");
            }
            setBusy(false);
          }} />
        {!!pinLive && <Text style={pg.body}>{pinLive}</Text>}
        {!!pinResult && (<>
          <Text style={pg.body}><Text style={pg.strong}>{pinResult.pincode}</Text> · {pinResult.region}{pinResult.remote ? " · remote zone" : ""}</Text>
          {pinResult.couriers.map((c) => (
            <Text key={c.courier} style={pg.body}>
              {c.serviceable ? "✓" : "✕"} {c.courier} — {c.days}{c.cod ? " · COD" : " · no COD"}</Text>))}
          <Text style={pg.muted}>{pinResult.note}</Text>
        </>)}
      </Section>, 9)}

      {wrap(<Section title="Compare couriers + book pickup" icon="git-compare-outline"
        sub="Live Shiprocket rates for pincode → pincode, else labelled estimate. Pickup saves a draft; booking is not placed yet.">
        <CityField label="From (pincode or city)" value={pick.from}
          onChangeText={(v) => { setPick({ ...pick, from: v }); setCompare(null); }}
          placeholder="Mumbai" />
        <CityField label="To (pincode or city)" value={pick.to}
          onChangeText={(v) => { setPick({ ...pick, to: v }); setCompare(null); }}
          placeholder="560001" />
        <Field label="Weight (kg)" value={pick.weight} keyboardType="numeric"
          onChangeText={(v) => { setPick({ ...pick,
            weight: v.replace(/[^0-9.]/g, "") }); setCompare(null); }}
          placeholder="1" />
        <Btn label={busy ? "Checking…" : "Compare couriers"} icon="git-compare-outline"
          busy={busy} onPress={() => runCompare(false)} />
        <Btn label="Save pickup draft" ghost icon="cube-outline"
          disabled={busy} onPress={() => runCompare(true)} />
        {!!compare && compare.results.map((r) => (
          <Text key={r.courier} style={pg.body}>
            {r.courier}{r.cheapest ? " · Cheapest" : r.fastest ? " · Fastest" : ""}: {r.priceLow === r.priceHigh ? `₹${r.priceLow}` : `₹${r.priceLow}–₹${r.priceHigh}`} · {r.daysLow}–{r.daysHigh} days{r.live ? " · live" : ""}</Text>))}
        {!!compare && <Text style={pg.muted}>{compare.note}</Text>}
        {pickups.map((p) => (
          <Row key={p.id}>
            <Text style={[pg.body, { flex: 1 }]}>Pickup draft: {p.from} → {p.to} · {p.courier} · {p.estimate}</Text>
            <Chip label="Remove" accessibilityLabel={`Remove pickup draft ${p.from} to ${p.to}`}
              onPress={() => confirmRemove("pickup draft", async () => {
                const next = pickups.filter((x) => x.id !== p.id);
                setPickups(next); await savePickups(next);
                setMsg("Pickup draft removed."); })} />
          </Row>))}
      </Section>, 10)}

      {wrap(<Section title="Language" icon="language-outline"
        sub="Hindi / Telugu / Tamil for key screens; full translation rolls out screen by screen.">
        <Row>{(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
          <Chip key={l} label={LANG_LABEL[l]} accessibilityLabel={`Language ${LANG_LABEL[l]}`} on={lang === l}
            onPress={async () => { setLang(l); await saveLang(l);
              setMsg(`Language set to ${LANG_LABEL[l]} for key screens.`); }} />))}</Row>
        <Text style={pg.body}>{t("home", lang)} · {t("addParcel", lang)} · {t("outForDelivery", lang)} · {t("delivered", lang)}</Text>
      </Section>, 11)}

      {wrap(<Section title="Widget + Live Activity" icon="phone-portrait-outline"
        sub="Snapshot the home-screen widget / Live Activity shows. Native widget ships with the next store build.">
        <View style={s.widget}>
          <Text style={[pg.strong, { color: colors.onAccent }]}>Dacovo</Text>
          <Text style={{ color: colors.onAccent }}>
            {widget.next ? `${widget.next.item} — ${widget.next.eta}` : "No active parcels"}
          </Text>
          <Text style={{ color: colors.onAccent }}>
            {widget.active} active · {widget.outToday} out today · COD ₹{widget.codDue.toLocaleString("en-IN")}
          </Text>
        </View>
      </Section>, 12)}

      {wrap(<Section title="Dacovo Premium ₹99/month" icon="diamond-outline"
        sub={isPremium ? "Premium active on this device."
          : "Unlimited parcels, AI priority, no ads, family sharing. Payment opens with store billing — no fake charge here."}>
        <Text style={pg.body}>Free: tracking, Gmail review, estimator, scan, import, scam check.</Text>
        <Text style={pg.body}>Premium: unlimited, Dacovo AI priority, no ads, family + widgets priority.</Text>
        {isPremium && premium.trialEnds && (
          <Text style={pg.body}>Trial ends {new Date(premium.trialEnds)
            .toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.</Text>)}
        {isPremium
          ? <Btn label="Turn off Premium (this device)" ghost onPress={() =>
              confirmRemove("Premium on this device", async () => {
              const next = { plan: "free" as const, trialEnds: premium.trialEnds };
              setPremium(next); await savePremium(next);
              setMsg("Premium turned off on this device."); })} />
          : premium.trialEnds
            ? <Text style={pg.body}>Free trial already used on this device.
                ₹99/month billing opens with store billing.</Text>
          : <Btn label="Start 7-day free trial" icon="diamond-outline" onPress={async () => {
              const next: PremiumState = { plan: "free",
                trialEnds: new Date(Date.now() + 7 * 86400000).toISOString() };
              setPremium(next); await savePremium(next);
              Alert.alert("Trial started", "7 days of Premium on this device. ₹99/month billing will be through the app store when it launches — nothing was charged.");
            }} />}
      </Section>, 13)}
      {((area === "family" && (active.length > 3 || active.length > 5))
        || (area === "delivery" && delivered.length > 5)) && (
        <Btn ghost label={showAll ? "Show less" : "Show all parcels"}
          icon={showAll ? "chevron-up-outline" : "chevron-down-outline"}
          onPress={() => setShowAll(!showAll)} />)}
    </ScrollView>
    <FloatingNotice text={msg} onClose={() => setMsg("")} />
    </>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    widget: { backgroundColor: c.accent, borderRadius: SPACING.radius,
      padding: SPACING.card, gap: SPACING.xs },
  });
}
