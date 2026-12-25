import { useEffect, useMemo, useRef, useState } from "react";
import { GestureResponderEvent, Image, Linking, Share, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import Svg, { Polyline } from "react-native-svg";
import { uid } from "@/lib/features";
import { Parcel } from "@/lib/parcels";
import { useTheme } from "@/lib/theme";
import {
  agentCallUrl, agentWhatsAppUrl, carbonEstimate, CarbonMode,
  complaintDraft, customsEstimate, CUSTOMS_CATEGORIES,
  delayExplanation, DraftRecord, dropPointQuery, endLiveActivity,
  insuranceDraft, labelPayload, loadDrafts, loadLockerPreference,
  loadProofs, loadRefunds, loadVault, lockerQuery, parcelDistanceKm,
  PlaceResult, ProofRecord, saveDrafts, saveLockerPreference, saveProofs,
  saveRefunds, saveVault, searchPlaces, slotDraft, updateLiveActivity,
  validPhone,
} from "@/lib/v14";
import { Accordion, Btn, Chip, EmptyState, Field, Notice, pageStyle, Row }
  from "@/components/ui";
import { QrCode } from "@/components/QrCode";

type ToolId = "agent" | "places" | "proof" | "help" | "money" | "label"
  | "gift" | "live";

export function V14ParcelTools({ parcel: p, onChange, onNotice }: {
  parcel: Parcel;
  onChange: (p: Parcel) => Promise<void>;
  onNotice: (text: string, error?: boolean) => void;
}) {
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const [open, setOpen] = useState<ToolId | null>(null);
  const toggle = (id: ToolId) => setOpen(open === id ? null : id);
  const [agentName, setAgentName] = useState(p.agentName ?? "");
  const [agentPhone, setAgentPhone] = useState(p.agentPhone ?? "");
  const [placeQuery, setPlaceQuery] = useState(dropPointQuery(p.courier));
  const [places, setPlaces] = useState<PlaceResult[] | null>(null);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [proofs, setProofs] = useState<ProofRecord[]>([]);
  const [signer, setSigner] = useState("");
  const [photoUri, setPhotoUri] = useState("");
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]);
  const padSize = useRef({ w: 300, h: 140 });
  const [slot, setSlot] = useState("tomorrow, 10 AM–1 PM");
  const [issue, setIssue] = useState("Parcel damaged / not received");
  const [value, setValue] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [customsValue, setCustomsValue] = useState("");
  const [customsShip, setCustomsShip] = useState("");
  const [category, setCategory] = useState<string>("electronics");
  const [weight, setWeight] = useState("1");
  const [mode, setMode] = useState<CarbonMode>("road");
  const [labelName, setLabelName] = useState("");
  const [labelPhone, setLabelPhone] = useState("");
  const [labelAddress, setLabelAddress] = useState("");
  const [labelCity, setLabelCity] = useState(p.destinationCity ?? "");
  const [labelPin, setLabelPin] = useState("");
  const [giftNote, setGiftNote] = useState(p.giftNote ?? "");
  const [lockerText, setLockerText] = useState(p.lockerPreference ?? "");

  useEffect(() => {
    loadProofs().then((all) => setProofs(
      all.filter((x) => x.trackingId === p.trackingId)));
    loadLockerPreference().then((pref) => {
      if (pref && !lockerText) {
        setLockerText(`${pref.name} — ${pref.address}. ${pref.instruction}`);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.trackingId]);

  const signaturePoint = (e: GestureResponderEvent) => ({
    x: Math.max(0, Math.min(100,
      e.nativeEvent.locationX / padSize.current.w * 100)),
    y: Math.max(0, Math.min(100,
      e.nativeEvent.locationY / padSize.current.h * 100)),
  });

  async function saveDraft(kind: DraftRecord["kind"], title: string,
      body: string) {
    const drafts = await loadDrafts();
    await saveDrafts([{ id: uid(), kind, trackingId: p.trackingId,
      title, body, at: new Date().toISOString() }, ...drafts]);
    onNotice("Draft saved in More → Drafts. Nothing was sent.");
  }
  async function shareText(title: string, body: string) {
    try { await Share.share({ title, message: body }); }
    catch { onNotice("Sharing was cancelled."); }
  }
  async function runPlaceSearch(query: string) {
    setPlaceQuery(query); setPlaceBusy(true);
    try {
      const near = p.destinationCity ?? p.currentCity;
      const found = await searchPlaces(query, near);
      setPlaces(found);
      if (!found.length) {
        onNotice("No mapped places found nearby. Try a pincode or "
          + "open the map search.", true);
      }
    } catch {
      setPlaces([]);
      onNotice("Place search is unavailable right now. Check your "
        + "connection and try again.", true);
    } finally { setPlaceBusy(false); }
  }
  async function pickProofPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      onNotice("Photo permission is needed to attach proof.", true);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"], quality: 0.7,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setPhotoUri(result.assets[0].uri);
      onNotice("Photo attached locally. It is not uploaded.");
    }
  }
  async function saveProof() {
    if (!photoUri && points.length < 3 && !signer.trim()) {
      onNotice("Add a photo, signature, or signer name first.", true);
      return;
    }
    const record: ProofRecord = { id: uid(), trackingId: p.trackingId,
      photoUri: photoUri || undefined, signer: signer.trim() || undefined,
      signaturePoints: points.length ? points : undefined,
      at: new Date().toISOString() };
    const all = await loadProofs();
    await saveProofs([record, ...all]);
    setProofs([record, ...proofs]);
    setPhotoUri(""); setPoints([]); setSigner("");
    onNotice("Proof of delivery saved on this device.");
  }

  const duty = CUSTOMS_CATEGORIES.find((c) => c.id === category)?.dutyPct ?? 10;
  const customs = customsEstimate({
    valueInr: Number(customsValue) || 0,
    shippingInr: Number(customsShip) || 0, dutyPct: duty });
  const distance = parcelDistanceKm(p);
  const carbon = carbonEstimate({ weightKg: Number(weight) || 0,
    distanceKm: distance ?? 0, mode });
  const label = labelPayload({ name: labelName || "Recipient",
    phone: labelPhone, address: labelAddress || "Address",
    city: labelCity || "City", pincode: labelPin || "PIN",
    trackingId: p.trackingId, courier: p.courier });

  return (
    <View style={{ gap: 12, marginTop: 18 }}>
      <Text style={[pg.h1, { fontSize: 19 }]}>More for this parcel</Text>
      <Text style={pg.muted}>
        Optional tools, only when you need them. Nothing here sends or
        books anything without you.
      </Text>

      <Accordion title="Delivery agent" icon="call-outline"
        sub="Call or WhatsApp the agent you saved"
        open={open === "agent"} onToggle={() => toggle("agent")}>
        <Field label="Agent name (optional)" value={agentName}
          onChangeText={setAgentName} placeholder="Delivery agent" />
        <Field label="Agent phone" value={agentPhone}
          onChangeText={setAgentPhone} placeholder="98765 43210"
          keyboardType="phone-pad" autoComplete="tel" />
        <Btn label="Save agent contact" ghost icon="save-outline"
          onPress={async () => {
            if (agentPhone && !validPhone(agentPhone)) {
              onNotice("Enter a valid phone number.", true); return;
            }
            await onChange({ ...p, agentName: agentName.trim() || undefined,
              agentPhone: agentPhone.trim() || undefined });
            onNotice("Agent contact saved for this parcel.");
          }} />
        <Row>
          <Chip label="Call agent" icon="call-outline"
            onPress={() => validPhone(agentPhone)
              ? Linking.openURL(agentCallUrl(agentPhone))
              : onNotice("Save a valid agent phone first.", true)} />
          <Chip label="WhatsApp agent" icon="logo-whatsapp"
            onPress={() => validPhone(agentPhone)
              ? Linking.openURL(agentWhatsAppUrl(p, agentPhone))
              : onNotice("Save a valid agent phone first.", true)} />
        </Row>
        <Notice text={"Dacovo never invents an agent number. Use the "
          + "number from the courier SMS/call, then call or message."} />
      </Accordion>

      <Accordion title="Drop points & lockers" icon="location-outline"
        sub="Real mapped places near the destination"
        open={open === "places"} onToggle={() => toggle("places")}>
        <Row>
          <Chip label="Courier drop points" icon="cube-outline"
            onPress={() => runPlaceSearch(dropPointQuery(p.courier))} />
          <Chip label="Parcel lockers" icon="lock-closed-outline"
            onPress={() => runPlaceSearch(lockerQuery())} />
        </Row>
        <Field label="Search places" value={placeQuery}
          onChangeText={setPlaceQuery}
          placeholder="Courier office, locker, pincode…" />
        <Btn label={placeBusy ? "Searching…" : "Search map"}
          icon="search-outline" busy={placeBusy}
          onPress={() => runPlaceSearch(placeQuery)} />
        {places === null ? (
          <EmptyState icon="map-outline" title="Search when you need it"
            sub="Results come from OpenStreetMap. Dacovo does not invent drop points or locker availability." />
        ) : !places.length ? (
          <EmptyState icon="search-outline" title="No mapped places found"
            sub="Try a nearby pincode, area name, or the courier's own locator." />
        ) : places.map((place) => (
          <View key={`${place.lat}-${place.lng}-${place.name}`}
            style={{ gap: 4, paddingVertical: 8,
              borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={pg.strong}>{place.name}</Text>
            <Text style={pg.muted}>{place.address}</Text>
            {!!place.distanceKm && (
              <Text style={pg.muted}>About {place.distanceKm} km from {
                p.destinationCity ?? p.currentCity}</Text>)}
            <Row>
              <Chip label="Open map" icon="map-outline"
                onPress={() => Linking.openURL(place.osmUrl)} />
              <Chip label="Use as locker preference" icon="bookmark-outline"
                onPress={async () => {
                  const text = `${place.name} — ${place.address}`;
                  setLockerText(text);
                  await saveLockerPreference({ name: place.name,
                    address: place.address,
                    instruction: "Prefer this pickup point when available.",
                    updatedAt: new Date().toISOString() });
                  await onChange({ ...p, lockerPreference: text });
                  onNotice("Locker/drop-point preference saved. "
                    + "Courier acceptance is not guaranteed.");
                }} />
            </Row>
          </View>
        ))}
      </Accordion>

      <Accordion title="Proof of delivery" icon="camera-outline"
        sub="Photo and signature, stored only on this device"
        open={open === "proof"} onToggle={() => toggle("proof")}>
        {!!photoUri && <Image source={{ uri: photoUri }}
          style={{ width: "100%", height: 190, borderRadius: 16 }}
          resizeMode="cover" />}
        <Btn label="Attach delivery photo" ghost icon="image-outline"
          onPress={pickProofPhoto} />
        <Field label="Received by" value={signer} onChangeText={setSigner}
          placeholder="Name of person who received it" />
        <Text style={pg.strong}>Signature</Text>
        <View onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => setPoints([signaturePoint(e)])}
          onResponderMove={(e) => setPoints((old) =>
            [...old.slice(-400), signaturePoint(e)])}
          onLayout={(e) => { padSize.current = {
            w: e.nativeEvent.layout.width,
            h: e.nativeEvent.layout.height }; }}
          accessibilityLabel="Signature pad. Draw with your finger."
          style={{ height: 140, borderRadius: 16, borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.surfaceAlt }}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100"
            preserveAspectRatio="none">
            {!!points.length && <Polyline
              points={points.map((pt) => `${pt.x},${pt.y}`).join(" ")}
              fill="none" stroke={colors.text} strokeWidth={1.4} />}
          </Svg>
        </View>
        <Row>
          <Chip label="Clear signature" icon="trash-outline"
            onPress={() => setPoints([])} />
          <Chip label="Save proof" icon="checkmark-circle-outline"
            onPress={saveProof} />
        </Row>
        {!proofs.length ? (
          <EmptyState icon="shield-checkmark-outline"
            title="No proof saved yet"
            sub="Useful for COD, family deliveries and disputes." />
        ) : proofs.map((proof) => (
          <View key={proof.id} style={{ gap: 6 }}>
            {!!proof.photoUri && <Image source={{ uri: proof.photoUri }}
              style={{ width: "100%", height: 160, borderRadius: 14 }}
              resizeMode="cover" />}
            <Text style={pg.body}>
              {proof.signer ? `Received by ${proof.signer} · ` : ""}
              {new Date(proof.at).toLocaleString("en-IN")}
              {proof.signaturePoints?.length ? " · signature saved" : ""}
            </Text>
          </View>
        ))}
      </Accordion>

      <Accordion title="Delay help & drafts" icon="sparkles-outline"
        sub="On-device explanation, complaint, slot and insurance drafts"
        open={open === "help"} onToggle={() => toggle("help")}>
        <Notice text={delayExplanation(p)} />
        <Btn label="Share complaint draft" ghost icon="mail-outline"
          onPress={() => shareText("Delivery complaint",
            complaintDraft(p))} />
        <Btn label="Save complaint draft" ghost icon="save-outline"
          onPress={() => saveDraft("complaint",
            `Complaint · ${p.trackingId}`, complaintDraft(p))} />
        <Field label="Preferred delivery slot" value={slot}
          onChangeText={setSlot} placeholder="Tomorrow, 10 AM–1 PM" />
        <Btn label="Share slot reschedule draft" ghost
          icon="time-outline"
          onPress={() => shareText("Delivery slot",
            slotDraft(p, slot))} />
        <Field label="Insurance issue" value={issue}
          onChangeText={setIssue} placeholder="Damaged / lost / missing item" />
        <Field label="Declared value (₹)" value={value}
          onChangeText={setValue} keyboardType="numeric"
          placeholder="1999" />
        <Btn label="Share insurance claim draft" ghost
          icon="shield-outline"
          onPress={() => shareText("Insurance claim draft",
            insuranceDraft(p, issue, Number(value) || 0))} />
        <Notice text={"Drafts only. Dacovo does not file complaints, "
          + "change courier slots, or submit insurance claims for you."} />
      </Accordion>

      <Accordion title="Refund, customs & carbon" icon="wallet-outline"
        sub="Track money back and estimate landed cost / footprint"
        open={open === "money"} onToggle={() => toggle("money")}>
        <Field label="Refund amount (₹)" value={refundAmount}
          onChangeText={setRefundAmount} keyboardType="numeric"
          placeholder="499" />
        <Btn label="Add refund tracker" ghost icon="cash-outline"
          onPress={async () => {
            const amount = Number(refundAmount);
            if (!amount) { onNotice("Enter the refund amount.", true); return; }
            const refunds = await loadRefunds();
            await saveRefunds([{ id: uid(), trackingId: p.trackingId,
              store: p.store ?? p.courier, amount, status: "requested",
              requestedAt: new Date().toISOString() }, ...refunds]);
            const vault = await loadVault();
            await saveVault([{ id: uid(), kind: "expense",
              title: `Refund expected · ${p.item}`,
              trackingId: p.trackingId, amount,
              date: new Date().toISOString().slice(0, 10) }, ...vault]);
            setRefundAmount("");
            onNotice("Refund added. Manage it in More → Refunds.");
          }} />
        <Text style={pg.strong}>Customs estimate (import)</Text>
        <Row>{CUSTOMS_CATEGORIES.map((c) => (
          <Chip key={c.id} label={c.label} on={category === c.id}
            onPress={() => setCategory(c.id)} />))}</Row>
        <Field label="Item value (₹)" value={customsValue}
          onChangeText={setCustomsValue} keyboardType="numeric" />
        <Field label="Shipping + insurance (₹)" value={customsShip}
          onChangeText={setCustomsShip} keyboardType="numeric" />
        {!!customsValue && <Notice text={
          `Estimated duty ₹${Math.round(customs.duty)}, cess `
          + `₹${Math.round(customs.cess)}, IGST ₹${Math.round(customs.igst)}. `
          + `Landed cost about ₹${Math.round(customs.landed)}. `
          + "Indicative only — actual customs assessment can differ."} />}
        <Text style={pg.strong}>Carbon estimate</Text>
        <Field label="Weight (kg)" value={weight} onChangeText={setWeight}
          keyboardType="numeric" />
        <Row>{(["road", "rail", "air", "sea"] as CarbonMode[]).map((m) => (
          <Chip key={m} label={m[0].toUpperCase() + m.slice(1)}
            on={mode === m} onPress={() => setMode(m)} />))}</Row>
        <Notice text={distance
          ? `About ${carbon.kgCo2e.toFixed(2)} kg CO₂e for `
            + `${distance} km by ${mode} (rough factor-based estimate).`
          : "Carbon estimate needs origin and destination cities."} />
      </Accordion>

      <Accordion title="Address label QR" icon="qr-code-outline"
        sub="Printable label made on this device"
        open={open === "label"} onToggle={() => toggle("label")}>
        <Field label="Recipient name" value={labelName}
          onChangeText={setLabelName} placeholder="Full name" />
        <Field label="Phone" value={labelPhone}
          onChangeText={setLabelPhone} keyboardType="phone-pad" />
        <Field label="Address" value={labelAddress}
          onChangeText={setLabelAddress} multiline
          placeholder="House, street, landmark" />
        <Field label="City" value={labelCity} onChangeText={setLabelCity} />
        <Field label="Pincode" value={labelPin} onChangeText={setLabelPin}
          keyboardType="numeric" maxLength={6} />
        <View style={{ borderWidth: 1, borderColor: colors.borderStrong,
          borderRadius: 18, padding: 16, gap: 10,
          backgroundColor: colors.surface }}>
          <Text style={[pg.strong, { textAlign: "center" }]}>
            DACOVO · {p.courier}</Text>
          <QrCode value={label} />
          <Text selectable style={[pg.body, { textAlign: "center" }]}>
            {label}</Text>
        </View>
        <Btn label="Share label text" ghost icon="share-outline"
          onPress={() => shareText("Dacovo address label", label)} />
        <Notice text={"Screenshot this label to print it. The QR is "
          + "generated locally; the address is not uploaded."} />
      </Accordion>

      <Accordion title="Gift mode & locker preference" icon="gift-outline"
        sub="Hide price and save pickup instructions"
        open={open === "gift"} onToggle={() => toggle("gift")}>
        <Row>
          <Chip label={p.giftMode ? "Gift mode on" : "Gift mode off"}
            on={!!p.giftMode} icon="gift-outline"
            onPress={async () => {
              await onChange({ ...p, giftMode: !p.giftMode,
                hidePrice: !p.giftMode ? true : p.hidePrice });
              onNotice(!p.giftMode
                ? "Gift mode on — price hidden in Dacovo and exports."
                : "Gift mode off.");
            }} />
          <Chip label={p.hidePrice ? "Price hidden" : "Price visible"}
            on={!!p.hidePrice} icon="eye-off-outline"
            onPress={async () => {
              await onChange({ ...p, hidePrice: !p.hidePrice });
              onNotice(!p.hidePrice ? "Price hidden for this parcel."
                : "Price visible again.");
            }} />
        </Row>
        <Field label="Gift note" value={giftNote} onChangeText={setGiftNote}
          placeholder="Happy birthday!" multiline />
        <Field label="Locker / pickup preference" value={lockerText}
          onChangeText={setLockerText} multiline
          placeholder="Prefer locker near office if delivery fails" />
        <Btn label="Save gift & locker preference" ghost
          icon="save-outline"
          onPress={async () => {
            await onChange({ ...p, giftNote: giftNote.trim() || undefined,
              lockerPreference: lockerText.trim() || undefined });
            if (lockerText.trim()) {
              await saveLockerPreference({ name: "Preferred pickup",
                address: lockerText.trim(),
                instruction: "Use when courier offers locker/drop-point.",
                updatedAt: new Date().toISOString() });
            }
            onNotice("Saved. Locker use still depends on the courier.");
          }} />
      </Accordion>

      <Accordion title="Live Activity / watch" icon="watch-outline"
        sub="Lock Screen, Dynamic Island and watch snapshot"
        open={open === "live"} onToggle={() => toggle("live")}>
        <Btn label="Start / update Live Activity" icon="pulse-outline"
          onPress={async () => {
            try {
              const result = await updateLiveActivity(p);
              onNotice(result.message);
            } catch {
              onNotice("Live Activity could not start on this build.",
                true);
            }
          }} />
        <Btn label="End Live Activity" ghost icon="stop-circle-outline"
          onPress={async () => {
            await endLiveActivity(p);
            onNotice("Live Activity ended for this parcel.");
          }} />
        <Notice text={"iOS needs the ActivityKit/WidgetKit target in "
          + "the native build. Android posts an ongoing update "
          + "notification. Watch data is saved as a snapshot for the "
          + "companion target."} />
      </Accordion>
    </View>
  );
}
