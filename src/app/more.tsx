import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Platform, ScrollView, Share, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { loadUser } from "@/lib/auth";
import { uid } from "@/lib/features";
import { loadParcels, Parcel, saveParcels, unblockTrackingId }
  from "@/lib/parcels";
import { useTheme } from "@/lib/theme";
import {
  acceptTeamInvite, carbonEstimate, CarbonMode, claimReferral,
  createApiKey, createTeam, csvToParcels, customsEstimate,
  CUSTOMS_CATEGORIES, DraftRecord, flushOfflineQueue, gmailAutoStatus,
  inviteTeamMember, listApiKeys, listTeams, loadDrafts, loadLockerPreference,
  loadOfflineQueue, loadProofs, loadRefunds, loadSellerShipments,
  loadSubscriptions, loadVault, nextSubscriptionDate, parcelsToCsv,
  ProofRecord, pushConfig, QueuedAction, referralInfo, RefundRecord,
  registerPush, revokeApiKey, saveDrafts, saveLockerPreference,
  saveOfflineQueue, saveRefunds, saveSellerShipments, saveSubscriptions,
  saveVault, saveWatchSnapshot, sellerDashboard, SellerShipment,
  setGmailAutoImport, SubscriptionRecord, syncCloudParcels, teamParcels,
  addTeamParcel, unregisterPush, VaultEntry, warrantyDaysLeft,
  watchSnapshot,
} from "@/lib/v14";
import { Accordion, Btn, Chip, EmptyState, Field, FloatingNotice,
  Notice, pageStyle, Row } from "@/components/ui";

type SectionId = "sync" | "csv" | "vault" | "refunds" | "subscriptions"
  | "drafts" | "seller" | "referral" | "teams" | "places" | "calc"
  | "devices";
const CATALOG: { id: SectionId; title: string; sub: string;
  icon: any; keywords: string }[] = [
  { id: "sync", title: "Cloud, Gmail, push & offline",
    sub: "Account sync, periodic Gmail review, notifications",
    icon: "cloud-outline", keywords: "cloud sync gmail auto import push web native offline queue backup" },
  { id: "csv", title: "CSV import & export", sub: "Move parcels in and out",
    icon: "document-text-outline", keywords: "csv spreadsheet import export download" },
  { id: "vault", title: "Expense & warranty vault",
    sub: "Receipts, spend and warranty expiry", icon: "shield-checkmark-outline",
    keywords: "expense warranty receipt vault bill" },
  { id: "refunds", title: "Refund tracker", sub: "Money expected back",
    icon: "cash-outline", keywords: "refund money back return" },
  { id: "subscriptions", title: "Subscriptions",
    sub: "Recurring deliveries and renewals", icon: "repeat-outline",
    keywords: "subscription recurring repeat delivery" },
  { id: "drafts", title: "Drafts & proof", sub: "Saved complaints, slots, claims, delivery proof",
    icon: "create-outline", keywords: "draft complaint slot insurance proof signature photo" },
  { id: "seller", title: "Seller dashboard & API keys",
    sub: "Shipments, COD due and hashed API keys", icon: "storefront-outline",
    keywords: "seller business dashboard api key shipments cod" },
  { id: "referral", title: "Referral", sub: "Invite friends to Dacovo",
    icon: "people-outline", keywords: "referral invite code friends" },
  { id: "teams", title: "Team roles", sub: "Owner, admin, member and viewer access",
    icon: "people-circle-outline", keywords: "team roles invite admin member viewer share" },
  { id: "places", title: "Locker preference", sub: "Preferred pickup point",
    icon: "lock-closed-outline", keywords: "locker drop point pickup preference" },
  { id: "calc", title: "Customs & carbon", sub: "Import landed cost and footprint",
    icon: "calculator-outline", keywords: "customs duty igst carbon co2 estimate" },
  { id: "devices", title: "Live Activity, shortcuts & watch",
    sub: "Lock Screen, Siri/Google and watch companion",
    icon: "watch-outline", keywords: "live activity dynamic island siri google assistant shortcuts watch wear" },
];

const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export default function More() {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<SectionId | null>(null);
  const [toast, setToast] = useState("");
  const [toastError, setToastError] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [busy, setBusy] = useState("");
  const [gmailAuto, setGmailAuto] = useState<any>(null);
  const [pushInfo, setPushInfo] = useState<any>(null);
  const [queue, setQueue] = useState<QueuedAction[]>([]);
  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState<Parcel[]>([]);
  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [vaultKind, setVaultKind] = useState<"expense" | "warranty">("expense");
  const [vaultTitle, setVaultTitle] = useState("");
  const [vaultAmount, setVaultAmount] = useState("");
  const [vaultExpiry, setVaultExpiry] = useState("");
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [refundStore, setRefundStore] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subDays, setSubDays] = useState("30");
  const [subNext, setSubNext] = useState(
    new Date().toISOString().slice(0, 10));
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [proofs, setProofs] = useState<ProofRecord[]>([]);
  const [seller, setSeller] = useState<any>(null);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [keyName, setKeyName] = useState("My shop");
  const [newKey, setNewKey] = useState("");
  const [shipTracking, setShipTracking] = useState("");
  const [shipItem, setShipItem] = useState("");
  const [shipAmount, setShipAmount] = useState("");
  const [localShipments, setLocalShipments] = useState<SellerShipment[]>([]);
  const [referral, setReferral] = useState<any>(null);
  const [claimCode, setClaimCode] = useState("");
  const [teams, setTeams] = useState<any[]>([]);
  const [teamName, setTeamName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [selectedTeam, setSelectedTeam] = useState("");
  const [teamParcelList, setTeamParcelList] = useState<any[]>([]);
  const [lockerName, setLockerName] = useState("");
  const [lockerAddress, setLockerAddress] = useState("");
  const [lockerInstruction, setLockerInstruction] = useState("");
  const [customsValue, setCustomsValue] = useState("");
  const [customsShip, setCustomsShip] = useState("");
  const [category, setCategory] = useState("electronics");
  const [weight, setWeight] = useState("1");
  const [distance, setDistance] = useState("1000");
  const [mode, setMode] = useState<CarbonMode>("road");

  const notice = useCallback((text: string, error = false) => {
    setToast(text); setToastError(error);
  }, []);
  const load = useCallback(async () => {
    const [user, allParcels, q, v, r, s, d, pr, shipments, locker] =
      await Promise.all([loadUser(), loadParcels(), loadOfflineQueue(),
        loadVault(), loadRefunds(), loadSubscriptions(), loadDrafts(),
        loadProofs(), loadSellerShipments(), loadLockerPreference()]);
    setUserEmail(user?.email ?? null);
    setParcels(allParcels); setQueue(q); setVault(v); setRefunds(r);
    setSubs(s); setDrafts(d); setProofs(pr);
    setLocalShipments(shipments);
    if (locker) {
      setLockerName(locker.name); setLockerAddress(locker.address);
      setLockerInstruction(locker.instruction);
    }
    gmailAutoStatus().then(setGmailAuto).catch(() => setGmailAuto(null));
    pushConfig().then(setPushInfo).catch(() => setPushInfo(null));
    if (user) {
      sellerDashboard().then(setSeller).catch(() => {});
      listApiKeys().then((x) => setApiKeys(x.keys ?? [])).catch(() => {});
      referralInfo().then(setReferral).catch(() => {});
      listTeams().then((x) => {
        setTeams(x.teams ?? []);
        if (x.teams?.[0]) setSelectedTeam(x.teams[0].id);
      }).catch(() => {});
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { flushOfflineQueue().then(load).catch(() => {}); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try { await fn(); }
    catch (e) {
      notice(e instanceof Error ? e.message
        : "Something went wrong. Please try again.", true);
    } finally { setBusy(""); }
  }
  async function shareText(title: string, body: string) {
    if (Platform.OS === "web" && typeof navigator !== "undefined"
        && navigator.clipboard) {
      await navigator.clipboard.writeText(body);
      notice(`${title} copied.`);
      return;
    }
    await Share.share({ title, message: body });
  }
  function downloadCsv() {
    const csv = parcelsToCsv(parcels);
    if (Platform.OS === "web" && typeof document !== "undefined"
        && typeof document.createElement === "function"
        && typeof URL.createObjectURL === "function") {
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = "dacovo-parcels.csv"; a.click();
      URL.revokeObjectURL(url);
      notice("CSV downloaded. Gift-hidden prices are blank.");
    } else {
      shareText("Dacovo parcels CSV", csv);
    }
  }

  const visible = CATALOG.filter((section) => {
    const q = query.trim().toLowerCase();
    return !q || `${section.title} ${section.sub} ${section.keywords}`
      .toLowerCase().includes(q);
  });
  const duty = CUSTOMS_CATEGORIES.find((c) => c.id === category)?.dutyPct ?? 10;
  const customs = customsEstimate({ valueInr: Number(customsValue) || 0,
    shippingInr: Number(customsShip) || 0, dutyPct: duty });
  const carbon = carbonEstimate({ weightKg: Number(weight) || 0,
    distanceKm: Number(distance) || 0, mode });
  const watch = watchSnapshot(parcels);

  const content: Record<SectionId, React.ReactNode> = {
    sync: <>
      <Notice text={userEmail
        ? `Signed in as ${userEmail}. Cloud sync merges by tracking ID; newer edits win, deletions stay deleted.`
        : "Guest mode: parcels stay on this device. Sign in from Account to use cloud sync, seller keys, referral and teams."} />
      <Btn label={busy === "cloud" ? "Syncing…" : "Sync parcels to account"}
        icon="cloud-upload-outline" busy={busy === "cloud"}
        onPress={() => run("cloud", async () => {
          const result = await syncCloudParcels();
          await load();
          notice(result.queued
            ? "Offline — sync queued and will retry automatically."
            : `Cloud sync done. Sent ${result.sent}, received ${result.received}, removed ${result.removed}.`);
        })} />
      <Text style={pg.strong}>Gmail periodic auto-import</Text>
      <Text style={pg.muted}>
        {gmailAuto
          ? `${gmailAuto.enabled ? "On" : "Off"} · checks daily · ${gmailAuto.pendingReview} waiting for review · cron ${gmailAuto.cronConfigured ? "configured" : "not configured on server yet"}.`
          : "Connect Gmail first, then turn this on. Candidates always wait for your review — never auto-added."}
      </Text>
      <Row>
        <Chip label={gmailAuto?.enabled ? "Turn off auto-import"
          : "Turn on auto-import"} icon="mail-outline"
          on={!!gmailAuto?.enabled}
          onPress={() => run("gmail", async () => {
            setGmailAuto(await setGmailAutoImport(!gmailAuto?.enabled));
            notice(!gmailAuto?.enabled
              ? "Gmail auto-import on. New orders will wait in review."
              : "Gmail auto-import off.");
          })} />
        <Chip label="Open Gmail review" icon="eye-outline"
          onPress={() => router.navigate("/gmail")} />
      </Row>
      <Text style={pg.strong}>Push notifications</Text>
      <Text style={pg.muted}>
        {pushInfo
          ? `${pushInfo.registrations} registration(s) on this account/device. Web Push ${pushInfo.webPushConfigured ? "configured" : "needs VAPID keys"}; server sending ${pushInfo.nativeSendingConfigured ? "configured" : "not configured yet"}.`
          : "Registration is stored securely; sending starts when provider credentials are configured."}
      </Text>
      <Row>
        <Chip label="Register this device" icon="notifications-outline"
          onPress={() => run("push", async () => {
            const result = await registerPush();
            setPushInfo(await pushConfig().catch(() => pushInfo));
            notice(result.queued
              ? "Offline — push registration queued."
              : "Push registration saved for this device.");
          })} />
        <Chip label="Unregister" icon="notifications-off-outline"
          onPress={() => run("push", async () => {
            await unregisterPush();
            setPushInfo(await pushConfig().catch(() => pushInfo));
            notice("Push registration removed for this device.");
          })} />
      </Row>
      <Text style={pg.strong}>Offline queue</Text>
      {!queue.length ? <EmptyState icon="checkmark-circle-outline"
        title="Nothing waiting" sub="Offline actions will appear here and retry when you reconnect." />
        : queue.map((item) => (
          <Text key={item.id} style={pg.body}>
            • {item.label} · {new Date(item.at).toLocaleString("en-IN")}
            {item.attempts ? ` · ${item.attempts} retries` : ""}
          </Text>))}
      {!!queue.length && <Row>
        <Chip label="Retry now" icon="refresh-outline"
          onPress={() => run("queue", async () => {
            const result = await flushOfflineQueue();
            setQueue(await loadOfflineQueue());
            notice(`Sent ${result.sent}. ${result.remaining} still waiting.`);
          })} />
        <Chip label="Clear queue" icon="trash-outline"
          onPress={async () => {
            await saveOfflineQueue([]); setQueue([]);
            notice("Offline queue cleared.");
          }} />
      </Row>}
    </>,
    csv: <>
      <Btn label="Export parcels CSV" icon="download-outline"
        onPress={downloadCsv} />
      <Field label="Paste CSV to import" value={csvText}
        onChangeText={(v) => { setCsvText(v); setCsvPreview(csvToParcels(v)); }}
        multiline placeholder={"trackingId,courier,item,status\nABC12345,Delhivery,Book,shipped"} />
      {!!csvText && <Notice text={csvPreview.length
        ? `${csvPreview.length} parcel(s) ready. Review, then add — nothing is added yet.`
        : "No valid tracking IDs found. Include a trackingId column."} />}
      {!!csvPreview.length && <>
        {csvPreview.slice(0, 8).map((p) => (
          <Text key={p.trackingId} style={pg.body}>
            • {p.item} · {p.courier} · {p.trackingId}</Text>))}
        <Btn label={`Add ${csvPreview.length} parcel(s)`}
          icon="add-circle-outline"
          onPress={() => run("csv", async () => {
            const existing = await loadParcels();
            const known = new Set(existing.map((p) =>
              p.trackingId.toUpperCase()));
            const fresh = csvPreview.filter((p) =>
              !known.has(p.trackingId.toUpperCase()));
            for (const p of fresh) await unblockTrackingId(p.trackingId);
            await saveParcels([...fresh, ...existing]);
            setCsvText(""); setCsvPreview([]);
            await load();
            notice(fresh.length
              ? `Added ${fresh.length} parcel(s) from CSV.`
              : "Those parcels are already tracked.");
          })} />
      </>}
    </>,
    vault: <>
      <Row>
        <Chip label="Expense" on={vaultKind === "expense"}
          onPress={() => setVaultKind("expense")} />
        <Chip label="Warranty" on={vaultKind === "warranty"}
          onPress={() => setVaultKind("warranty")} />
      </Row>
      <Field label="Title" value={vaultTitle} onChangeText={setVaultTitle}
        placeholder="Phone, shoes, courier charge…" />
      <Field label="Amount (₹)" value={vaultAmount}
        onChangeText={setVaultAmount} keyboardType="numeric" />
      {vaultKind === "warranty" && <Field label="Warranty expires (YYYY-MM-DD)"
        value={vaultExpiry} onChangeText={setVaultExpiry}
        placeholder="2027-12-25" />}
      <Btn label="Save to vault" icon="save-outline"
        onPress={async () => {
          if (!vaultTitle.trim()) { notice("Enter a title.", true); return; }
          const next = [{ id: uid(), kind: vaultKind,
            title: vaultTitle.trim(),
            amount: Number(vaultAmount) || undefined,
            date: new Date().toISOString().slice(0, 10),
            expires: vaultExpiry || undefined }, ...vault];
          setVault(next); await saveVault(next);
          setVaultTitle(""); setVaultAmount(""); setVaultExpiry("");
          notice("Saved in your vault on this device.");
        }} />
      {!vault.length ? <EmptyState icon="shield-checkmark-outline"
        title="Vault is empty" sub="Save expenses and warranty dates here." />
        : vault.map((entry) => {
          const days = warrantyDaysLeft(entry);
          return <View key={entry.id} style={{ gap: 4 }}>
            <Text style={pg.body}>• {entry.title}
              {entry.amount ? ` · ${money(entry.amount)}` : ""}
              {entry.kind === "warranty" && days !== null
                ? ` · warranty ${days < 0 ? "expired" : `${days} days left`}`
                : ""}</Text>
            <Chip label="Delete" icon="trash-outline" onPress={async () => {
              const next = vault.filter((x) => x.id !== entry.id);
              setVault(next); await saveVault(next);
            }} />
          </View>;
        })}
      {!!vault.length && <Notice text={`Recorded expenses: ${money(
        vault.filter((x) => x.kind === "expense")
          .reduce((sum, x) => sum + (x.amount ?? 0), 0))}.`} />}
    </>,
    refunds: <>
      <Field label="Store" value={refundStore} onChangeText={setRefundStore}
        placeholder="Amazon, Flipkart…" />
      <Field label="Amount (₹)" value={refundAmount}
        onChangeText={setRefundAmount} keyboardType="numeric" />
      <Btn label="Track refund" icon="cash-outline" onPress={async () => {
        const amount = Number(refundAmount);
        if (!refundStore.trim() || !amount) {
          notice("Enter store and amount.", true); return;
        }
        const next = [{ id: uid(), store: refundStore.trim(), amount,
          status: "requested" as const,
          requestedAt: new Date().toISOString() }, ...refunds];
        setRefunds(next); await saveRefunds(next);
        setRefundStore(""); setRefundAmount("");
        notice("Refund tracker added.");
      }} />
      {!refunds.length ? <EmptyState icon="cash-outline"
        title="No refunds tracked" sub="Add one when a store owes you money back." />
        : refunds.map((refund) => (
          <View key={refund.id} style={{ gap: 6 }}>
            <Text style={pg.body}>• {refund.store} · {money(refund.amount)}
              {" "}· {refund.status}</Text>
            <Row>{(["requested", "approved", "received", "rejected"] as const)
              .map((status) => <Chip key={status} label={status}
                on={refund.status === status} onPress={async () => {
                  const next = refunds.map((x) => x.id === refund.id
                    ? { ...x, status } : x);
                  setRefunds(next); await saveRefunds(next);
                }} />)}
              <Chip label="Delete" icon="trash-outline" onPress={async () => {
                const next = refunds.filter((x) => x.id !== refund.id);
                setRefunds(next); await saveRefunds(next);
              }} />
            </Row>
          </View>))}
      {!!refunds.length && <Notice text={`Still expected: ${money(
        refunds.filter((x) => x.status === "requested"
          || x.status === "approved")
          .reduce((sum, x) => sum + x.amount, 0))}.`} />}
    </>,
    subscriptions: <>
      <Field label="Name" value={subName} onChangeText={setSubName}
        placeholder="Coffee, pet food, medicines…" />
      <Field label="Amount (₹)" value={subAmount}
        onChangeText={setSubAmount} keyboardType="numeric" />
      <Field label="Every how many days?" value={subDays}
        onChangeText={setSubDays} keyboardType="numeric" />
      <Field label="Next date (YYYY-MM-DD)" value={subNext}
        onChangeText={setSubNext} />
      <Btn label="Add subscription" icon="repeat-outline"
        onPress={async () => {
          if (!subName.trim()) { notice("Enter a name.", true); return; }
          const next = [{ id: uid(), name: subName.trim(),
            amount: Number(subAmount) || undefined,
            cadenceDays: Number(subDays) || 30,
            nextDate: nextSubscriptionDate(subNext, Number(subDays) || 30),
            active: true }, ...subs];
          setSubs(next); await saveSubscriptions(next);
          setSubName(""); setSubAmount("");
          notice("Subscription saved. Dacovo does not place orders for you.");
        }} />
      {!subs.length ? <EmptyState icon="repeat-outline"
        title="No subscriptions" sub="Track recurring deliveries without cluttering Home." />
        : subs.map((sub) => (
          <View key={sub.id} style={{ gap: 6 }}>
            <Text style={pg.body}>• {sub.name}
              {sub.amount ? ` · ${money(sub.amount)}` : ""}
              {" "}· every {sub.cadenceDays} days · next {sub.nextDate}
              {sub.active ? "" : " · paused"}</Text>
            <Row>
              <Chip label={sub.active ? "Pause" : "Resume"}
                onPress={async () => {
                  const next = subs.map((x) => x.id === sub.id
                    ? { ...x, active: !x.active } : x);
                  setSubs(next); await saveSubscriptions(next);
                }} />
              <Chip label="Mark ordered" onPress={async () => {
                const date = new Date(`${sub.nextDate}T12:00:00`);
                date.setDate(date.getDate() + sub.cadenceDays);
                const next = subs.map((x) => x.id === sub.id
                  ? { ...x, nextDate: date.toISOString().slice(0, 10) } : x);
                setSubs(next); await saveSubscriptions(next);
                notice("Next subscription date moved forward.");
              }} />
              <Chip label="Delete" icon="trash-outline" onPress={async () => {
                const next = subs.filter((x) => x.id !== sub.id);
                setSubs(next); await saveSubscriptions(next);
              }} />
            </Row>
          </View>))}
    </>,
    drafts: <>
      {!drafts.length && !proofs.length
        ? <EmptyState icon="create-outline" title="No drafts or proof yet"
          sub="Create them from a parcel's More section." />
        : <>
          {drafts.map((draft) => (
            <View key={draft.id} style={{ gap: 6 }}>
              <Text style={pg.strong}>{draft.title}</Text>
              <Text style={pg.muted} numberOfLines={3}>{draft.body}</Text>
              <Row>
                <Chip label="Share draft" icon="share-outline"
                  onPress={() => shareText(draft.title, draft.body)} />
                <Chip label="Delete" icon="trash-outline"
                  onPress={async () => {
                    const next = drafts.filter((x) => x.id !== draft.id);
                    setDrafts(next); await saveDrafts(next);
                  }} />
              </Row>
            </View>))}
          {!!proofs.length && <Text style={pg.strong}>Proof of delivery</Text>}
          {proofs.map((proof) => (
            <Text key={proof.id} style={pg.body}>• {proof.trackingId}
              {proof.signer ? ` · received by ${proof.signer}` : ""}
              {" "}· {new Date(proof.at).toLocaleString("en-IN")}</Text>))}
        </>}
    </>,
    seller: <>
      <Notice text={userEmail
        ? seller
          ? `${seller.shipments} shipment(s) · recorded ${money(seller.recordedAmount)} · COD due ${money(seller.codDue)}.`
          : "Seller dashboard loads from your account shipments."
        : "Sign in to create API keys and sync seller shipments. Local shipment notes still work below."} />
      <Field label="Shipment tracking ID" value={shipTracking}
        onChangeText={setShipTracking} autoCapitalize="characters" />
      <Field label="Item" value={shipItem} onChangeText={setShipItem} />
      <Field label="COD / amount (₹)" value={shipAmount}
        onChangeText={setShipAmount} keyboardType="numeric" />
      <Btn label="Add seller shipment" icon="cube-outline"
        onPress={() => run("seller", async () => {
          if (shipTracking.trim().length < 5) {
            notice("Enter a valid tracking ID.", true); return;
          }
          const shipment: SellerShipment = {
            trackingId: shipTracking.trim().toUpperCase(),
            courier: "Other", item: shipItem.trim() || undefined,
            status: "created", amount: shipAmount || undefined,
            codAmount: shipAmount || undefined };
          const next = [shipment, ...localShipments.filter((x) =>
            x.trackingId !== shipment.trackingId)];
          setLocalShipments(next); await saveSellerShipments(next);
          setShipTracking(""); setShipItem(""); setShipAmount("");
          notice("Seller shipment saved. Use the API key endpoint to "
            + "add shipments from your shop system.");
        })} />
      {localShipments.slice(0, 10).map((shipment) => (
        <Text key={shipment.trackingId} style={pg.body}>
          • {shipment.trackingId} · {shipment.item ?? "Shipment"}
          {shipment.codAmount ? ` · COD ₹${shipment.codAmount}` : ""}
        </Text>))}
      <Text style={pg.strong}>API keys</Text>
      <Field label="Key name" value={keyName} onChangeText={setKeyName} />
      <Btn label="Create API key" ghost icon="key-outline"
        onPress={() => run("key", async () => {
          const created = await createApiKey(keyName);
          setNewKey(created.apiKey);
          setApiKeys((await listApiKeys()).keys ?? []);
          notice("API key created. Copy it now — it is shown once.");
        })} />
      {!!newKey && <>
        <Notice text={"Copy this key now. Only its hash is stored; "
          + "Dacovo cannot show it again."} />
        <Text selectable style={pg.body}>{newKey}</Text>
        <Btn label="Copy API key" ghost icon="copy-outline"
          onPress={() => shareText("Dacovo seller API key", newKey)} />
      </>}
      {apiKeys.map((key) => (
        <View key={key.id} style={{ gap: 6 }}>
          <Text style={pg.body}>• {key.name} · {key.prefix}…
            {key.revoked ? " · revoked" : ""}</Text>
          {!key.revoked && <Chip label="Revoke key" icon="ban-outline"
            onPress={() => run("key", async () => {
              await revokeApiKey(key.id);
              setApiKeys((await listApiKeys()).keys ?? []);
              notice("API key revoked.");
            })} />}
        </View>))}
      <Notice text={"API: POST /api/seller/shipments and GET "
        + "/api/seller/shipments with header X-Dacovo-Api-Key."} />
    </>,
    referral: <>
      <Notice text={referral
        ? `Your code: ${referral.code} · ${referral.joined} joined. ${referral.reward}`
        : "Sign in to get your referral code."} />
      {!!referral?.code && <Btn label="Share referral code"
        icon="share-outline"
        onPress={() => shareText("Dacovo referral",
          `Track parcels with Dacovo. Use my referral code ${referral.code}.`)} />}
      <Field label="Have a referral code?" value={claimCode}
        onChangeText={setClaimCode} autoCapitalize="characters"
        placeholder="DACO-XXXXXX" />
      <Btn label="Claim referral" ghost icon="gift-outline"
        onPress={() => run("referral", async () => {
          await claimReferral(claimCode.trim());
          setClaimCode("");
          notice("Referral claimed. Thank you!");
        })} />
    </>,
    teams: <>
      <Notice text={userEmail
        ? "Roles: owner/admin manage, member adds parcels, viewer reads only. Invites accept after signing in with the invited email."
        : "Sign in to create or join a team."} />
      <Field label="Team name" value={teamName} onChangeText={setTeamName}
        placeholder="Family, shop ops…" />
      <Btn label="Create team" icon="people-outline"
        onPress={() => run("team", async () => {
          const created = await createTeam(teamName.trim() || "My team");
          const list = await listTeams();
          setTeams(list.teams ?? []);
          setSelectedTeam(created.team.id);
          setTeamName("");
          notice("Team created. You are the owner.");
        })} />
      {!teams.length ? <EmptyState icon="people-outline"
        title="No teams yet" sub="Create one for family or shop operations." />
        : teams.map((team) => (
          <View key={team.id} style={{ gap: 6 }}>
            <Text style={pg.body}>• {team.name} · your role {team.role}
              {" "}· {team.status}</Text>
            <Text style={pg.muted}>
              {(team.members ?? []).map((m: any) =>
                `${m.email} (${m.role}, ${m.status})`).join(" · ")}
            </Text>
            <Row>
              <Chip label="Select" on={selectedTeam === team.id}
                onPress={() => setSelectedTeam(team.id)} />
              {team.status === "invited" && <Chip label="Accept invite"
                icon="checkmark-outline"
                onPress={() => run("team", async () => {
                  await acceptTeamInvite(team.id);
                  setTeams((await listTeams()).teams ?? []);
                  notice("Team invite accepted.");
                })} />}
              <Chip label="View team parcels" icon="cube-outline"
                onPress={() => run("team", async () => {
                  const result = await teamParcels(team.id);
                  setSelectedTeam(team.id);
                  setTeamParcelList(result.parcels ?? []);
                })} />
            </Row>
          </View>))}
      {!!selectedTeam && <>
        <Field label="Invite email" value={inviteEmail}
          onChangeText={setInviteEmail} keyboardType="email-address"
          autoCapitalize="none" />
        <Row>{["admin", "member", "viewer"].map((role) => (
          <Chip key={role} label={role} on={inviteRole === role}
            onPress={() => setInviteRole(role)} />))}</Row>
        <Btn label="Invite member" ghost icon="person-add-outline"
          onPress={() => run("team", async () => {
            const result = await inviteTeamMember(
              selectedTeam, inviteEmail.trim(), inviteRole);
            setInviteEmail("");
            setTeams((await listTeams()).teams ?? []);
            notice(result.note ?? "Invite saved.");
          })} />
        {!!parcels[0] && <Btn label={`Share latest parcel with team`}
          ghost icon="share-outline"
          onPress={() => run("team", async () => {
            const result = await addTeamParcel(selectedTeam, parcels[0]);
            notice(result.queued
              ? "Offline — team share queued."
              : "Parcel shared with the team.");
          })} />}
        {teamParcelList.map((parcel: any) => (
          <Text key={parcel.trackingId} style={pg.body}>
            • {parcel.item ?? "Parcel"} · {parcel.trackingId}
            {" "}· {parcel.status}</Text>))}
      </>}
    </>,
    places: <>
      <Field label="Locker / drop-point name" value={lockerName}
        onChangeText={setLockerName} placeholder="Amazon Locker, courier office…" />
      <Field label="Address" value={lockerAddress}
        onChangeText={setLockerAddress} multiline />
      <Field label="Instruction" value={lockerInstruction}
        onChangeText={setLockerInstruction} multiline
        placeholder="Use if home delivery fails" />
      <Btn label="Save locker preference" icon="save-outline"
        onPress={async () => {
          await saveLockerPreference({ name: lockerName.trim(),
            address: lockerAddress.trim(),
            instruction: lockerInstruction.trim(),
            updatedAt: new Date().toISOString() });
          notice("Locker preference saved. Courier acceptance "
            + "depends on the courier and availability.");
        }} />
      <Btn label="Find lockers near latest parcel" ghost
        icon="search-outline"
        onPress={() => {
          const city = parcels[0]?.destinationCity
            ?? parcels[0]?.currentCity ?? "India";
          Linking.openURL("https://www.openstreetmap.org/search?query="
            + encodeURIComponent(`parcel locker ${city}`));
        }} />
      <Notice text={"For mapped results inside Dacovo, open a parcel → "
        + "More → Drop points & lockers."} />
    </>,
    calc: <>
      <Text style={pg.strong}>Customs estimate</Text>
      <Row>{CUSTOMS_CATEGORIES.map((c) => (
        <Chip key={c.id} label={c.label} on={category === c.id}
          onPress={() => setCategory(c.id)} />))}</Row>
      <Field label="Item value (₹)" value={customsValue}
        onChangeText={setCustomsValue} keyboardType="numeric" />
      <Field label="Shipping + insurance (₹)" value={customsShip}
        onChangeText={setCustomsShip} keyboardType="numeric" />
      {!!customsValue && <Notice text={
        `Duty ${money(customs.duty)}, cess ${money(customs.cess)}, `
        + `IGST ${money(customs.igst)}. Landed cost about `
        + `${money(customs.landed)}. Indicative only.`} />}
      <Text style={pg.strong}>Carbon estimate</Text>
      <Field label="Weight (kg)" value={weight} onChangeText={setWeight}
        keyboardType="numeric" />
      <Field label="Distance (km)" value={distance}
        onChangeText={setDistance} keyboardType="numeric" />
      <Row>{(["road", "rail", "air", "sea"] as CarbonMode[]).map((m) => (
        <Chip key={m} label={m[0].toUpperCase() + m.slice(1)}
          on={mode === m} onPress={() => setMode(m)} />))}</Row>
      <Notice text={`About ${carbon.kgCo2e.toFixed(2)} kg CO₂e by ${mode}. `
        + "Rough factor-based estimate, not a courier-certified footprint."} />
    </>,
    devices: <>
      <Notice text={`Watch snapshot: ${watch.headline} · ${watch.subline} `
        + `· ${watch.active} active · ${watch.outToday} out today.`} />
      <Btn label="Refresh watch snapshot" ghost icon="watch-outline"
        onPress={async () => {
          await saveWatchSnapshot(await loadParcels());
          notice("Watch snapshot saved for the companion target.");
        }} />
      <Text style={pg.strong}>Shortcuts</Text>
      <Text style={pg.muted}>
        Deep links: trackly://shortcut?action=add,
        trackly://shortcut?action=track, trackly://shortcut?action=cod.
        iOS App Intents and Android App Shortcuts code/docs are in the
        repo; native targets must be included in the store build.
      </Text>
      <Row>
        <Chip label="Test Add shortcut" icon="add-circle-outline"
          onPress={() => router.navigate("/shortcut?action=add" as never)} />
        <Chip label="Test COD shortcut" icon="cash-outline"
          onPress={() => router.navigate("/shortcut?action=cod" as never)} />
      </Row>
      <Text style={pg.strong}>Live Activity</Text>
      <Text style={pg.muted}>
        Open any parcel → More → Live Activity / watch. iOS shows it
        when the ActivityKit target is in the native build; Android
        posts an ongoing update notification.
      </Text>
      <Btn label="Open latest parcel" ghost icon="cube-outline"
        onPress={() => parcels[0]
          ? router.navigate(`/parcel/${parcels[0].id}` as never)
          : notice("Add a parcel first.", true)} />
    </>,
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
        keyboardShouldPersistTaps="handled">
        <View style={{ gap: 6 }}>
          <Text style={pg.h1}>More tools</Text>
          <Text style={pg.muted}>
            Everything extra, searchable and tucked away. Home stays clean.
          </Text>
        </View>
        <Field label="Search tools" value={query} onChangeText={setQuery}
          placeholder="Try cloud, refund, locker, API, watch…"
          autoCapitalize="none" returnKeyType="search" />
        {!visible.length
          ? <EmptyState icon="search-outline" title="No tools match"
            sub="Try cloud, CSV, refund, seller, team or watch." />
          : visible.map((section) => (
            <Accordion key={section.id} title={section.title}
              sub={section.sub} icon={section.icon}
              open={open === section.id || (!!query.trim()
                && visible.length === 1)}
              onToggle={() => setOpen(open === section.id
                ? null : section.id)}>
              {content[section.id]}
            </Accordion>))}
      </ScrollView>
      <FloatingNotice text={toast} error={toastError}
        onClose={() => setToast("")} />
    </View>
  );
}
