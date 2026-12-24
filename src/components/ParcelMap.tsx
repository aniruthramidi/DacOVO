import { useEffect, useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { distanceKm, findCity } from "@/lib/cities";
import { Parcel, statusColor, STATUS_LABEL } from "@/lib/parcels";
import { ThemeColors, useTheme } from "@/lib/theme";

// react-native-maps ships with Expo Go on iOS/Android; guard for web/unsupported.
let MapView: any = null, Marker: any = null, Polyline: any = null, Callout: any = null;
try {
  if (Platform.OS !== "web") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const maps = require("react-native-maps");
    MapView = maps.default; Marker = maps.Marker;
    Polyline = maps.Polyline; Callout = maps.Callout;
  }
} catch { MapView = null; }

interface Stop {
  name: string; state?: string; lat: number; lng: number;
  role: string; color: string; detail?: string;
}

/** Map stops in journey order: shipment creation/first scan, every scan
 * city the product moved through, current city, then destination. */
export function parcelStops(p: Parcel, scheme: "light" | "dark" = "dark"): Stop[] {
  const points = (p.routePoints ?? []).filter((pt) =>
    pt && typeof pt.lat === "number" && typeof pt.lng === "number" && pt.city);
  const stops: Stop[] = points.map((pt, i) => {
    const known = findCity(pt.city);
    const isFirst = i === 0, isLast = i === points.length - 1;
    const when = pt.datetime ? new Date(pt.datetime).toLocaleString("en-IN",
      { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
    return {
      name: pt.city, state: known?.state, lat: pt.lat, lng: pt.lng,
      role: isFirst && points.length > 1 ? "Shipment created"
        : isLast ? (p.status === "delivered" ? "Delivered in" : "Currently in")
        : "Passed through",
      color: isLast ? statusColor(p.status, scheme) : isFirst ? "#9E9E9E" : "#00B8D4",
      detail: [pt.status, pt.location && pt.location !== pt.city ? pt.location : null,
        when].filter(Boolean).join(" · ") || undefined,
    };
  });
  if (!stops.length) {
    // No journey yet: fall back to origin/current cities if known.
    const add = (name: string | undefined, role: string, color: string) => {
      const city = findCity(name);
      if (city && !stops.some((s) => s.name === city.name)) {
        stops.push({ name: city.name, state: city.state, lat: city.lat,
          lng: city.lng, role, color });
      }
    };
    add(p.originCity, "Shipment created", "#9E9E9E");
    add(p.currentCity, p.status === "delivered" ? "Delivered in" : "Currently in",
      statusColor(p.status, scheme));
  }
  const dest = findCity(p.destinationCity);
  if (dest && stops[stops.length - 1]?.name !== dest.name) {
    stops.push({ name: dest.name, state: dest.state, lat: dest.lat,
      lng: dest.lng, role: "Delivering to", color: "#00E5FF" });
  }
  return stops;
}

export default function ParcelMap({ parcel, height = 260, interactive = true }:
  { parcel: Parcel; height?: number; interactive?: boolean }) {
  const { colors, scheme } = useTheme();
  const stops = useMemo(() => parcelStops(parcel, scheme), [parcel, scheme]);
  const s = useMemo(() => makeStyles(colors), [colors]);
  const mapRef = useRef<any>(null);
  const coordsKey = stops.map((st) => `${st.lat},${st.lng}`).join("|");
  // Re-fit as the product moves and new scan stops arrive.
  useEffect(() => {
    if (coordsKey.split("|").length > 1) {
      const pts = coordsKey.split("|").map((pair) => {
        const [latitude, longitude] = pair.split(",").map(Number);
        return { latitude, longitude };
      });
      mapRef.current?.fitToCoordinates(pts, {
        edgePadding: { top: 50, right: 50, bottom: 50, left: 50 }, animated: true });
    }
  }, [coordsKey]);

  if (!stops.length) {
    return (
      <View style={[s.fallback, { height }]}>
        <Ionicons name="map-outline" size={28} color={colors.placeholder} />
        <Text style={s.fallbackT}>Route map will appear when the courier shares the first scan location.</Text>
      </View>
    );
  }

  const coords = stops.map((st) => ({ latitude: st.lat, longitude: st.lng }));
  const hasDestination = stops[stops.length - 1]?.role === "Delivering to";
  const travelled = hasDestination ? coords.slice(0, -1) : coords;
  const lats = coords.map((c) => c.latitude), lngs = coords.map((c) => c.longitude);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(1.2, (Math.max(...lats) - Math.min(...lats)) * 1.5),
    longitudeDelta: Math.max(1.2, (Math.max(...lngs) - Math.min(...lngs)) * 1.5),
  };
  const routeKm = travelled.length > 1 ? travelled.slice(1).reduce((sum, c, i) =>
    sum + distanceKm({ name: "", state: "", lat: travelled[i].latitude, lng: travelled[i].longitude },
      { name: "", state: "", lat: c.latitude, lng: c.longitude }), 0) : 0;

  if (!MapView) {
    return (
      <View style={[s.fallback, { height }]}>
        <Ionicons name="navigate-outline" size={28} color={colors.accentIcon} />
        <Text style={s.routeT}>{stops.map((st) => st.name).join("  →  ")}</Text>
        <Text style={s.fallbackT}>
          {routeKm ? `${routeKm} km · ` : ""}{STATUS_LABEL[parcel.status]} (map needs iOS/Android)
        </Text>
      </View>
    );
  }

  return (
    <View style={[s.wrap, { height }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        pitchEnabled={false}
        rotateEnabled={false}
        toolbarEnabled={false}
        userInterfaceStyle={scheme}
        onMapReady={() => {
          if (coords.length > 1) {
            mapRef.current?.fitToCoordinates(coords, {
              edgePadding: { top: 50, right: 50, bottom: 50, left: 50 }, animated: true });
          }
        }}
      >
        {travelled.length > 1 && (
          <Polyline coordinates={travelled} strokeColor={colors.accent} strokeWidth={3} />
        )}
        {hasDestination && travelled.length > 0 && (
          <Polyline coordinates={[travelled[travelled.length - 1], coords[coords.length - 1]]}
            strokeColor={colors.accent} strokeWidth={3} lineDashPattern={[8, 6]} />
        )}
        {stops.map((st, i) => (
          <Marker key={`${st.name}-${i}`} coordinate={{ latitude: st.lat, longitude: st.lng }}
            pinColor={st.color} title={st.name} description={st.role}>
            <Callout tooltip={false}>
              <View style={s.callout}>
                <Text style={s.calloutTitle}>{st.name}{st.state ? `, ${st.state}` : ""}</Text>
                <Text style={s.calloutSub}>{st.role} · {parcel.courier}</Text>
                {!!st.detail && <Text style={s.calloutSub}>{st.detail}</Text>}
              </View>
            </Callout>
          </Marker>
        ))}
      </MapView>
      {!!routeKm && (
        <View style={s.badge}>
          <Ionicons name="navigate" size={13} color={colors.onAccent} />
          <Text style={s.badgeT}>{stops[0].name} → {travelled.length ? stops[travelled.length - 1].name : stops[stops.length - 1].name} · {routeKm} km</Text>
        </View>
      )}
      {interactive && (
        <Pressable style={s.recenter} onPress={() => mapRef.current?.animateToRegion(region, 600)}>
          <Ionicons name="locate" size={18} color="#FFFFFF" />
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  fallback: { borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt,
    alignItems: "center", justifyContent: "center", gap: 8, padding: 20 },
  fallbackT: { color: c.textMuted, textAlign: "center", lineHeight: 20 },
  routeT: { color: c.text, fontWeight: "800", fontSize: 16, textAlign: "center" },
  badge: { position: "absolute", left: 12, bottom: 12, flexDirection: "row", alignItems: "center",
    gap: 6, backgroundColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  badgeT: { color: c.onAccent, fontWeight: "800", fontSize: 12 },
  recenter: { position: "absolute", right: 12, top: 12, width: 38, height: 38, borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.85)", alignItems: "center", justifyContent: "center" },
  callout: { padding: 4, minWidth: 140 },
  calloutTitle: { fontWeight: "800", color: "#000000" },
  calloutSub: { color: "#616161", marginTop: 2, fontSize: 12 },
}); }
