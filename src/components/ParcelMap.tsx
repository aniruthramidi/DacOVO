import { useEffect, useMemo, useState } from "react";
import { Animated, Image, Linking, PanResponder, Pressable, StyleSheet,
  Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { RoutePoint } from "@/lib/parcels";
import type { City } from "@/lib/cities";
import { useTheme } from "@/lib/theme";
import { GlassBackdrop } from "@/components/Glass";

/**
 * Parcel movement map — free, no API key, same code on iOS/Android/PWA.
 *
 * Basemap: OpenStreetMap raster tiles (© OpenStreetMap contributors,
 * ODbL) fetched as plain images and positioned with Web-Mercator math;
 * route polyline + markers are drawn as native views on top. No native
 * map SDK, so no Google Maps key (Android), no Mapbox token, and the
 * PWA gets the identical map. Tile requests reveal only the city-level
 * area being viewed — never the tracking ID or exact address.
 * Locations are city-level courier scan cities, not live GPS.
 */

const TILE = 256;
const HEIGHT = 260;
const MIN_ZOOM = 4;
const MAX_ZOOM = 13;

interface Stop { city: string; lat: number; lng: number; kind: "origin" | "scan" | "current" | "destination" }

/** Web-Mercator world pixel coordinates at a zoom level. */
function project(lat: number, lng: number, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Highest zoom at which every stop fits the viewport with padding. */
function fitZoom(stops: Stop[], width: number) {
  if (stops.length < 2) return 10;
  for (let z = MAX_ZOOM; z >= MIN_ZOOM; z--) {
    const pts = stops.map((s) => project(s.lat, s.lng, z));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) <= width - 96
        && Math.max(...ys) - Math.min(...ys) <= HEIGHT - 96) return z;
  }
  return MIN_ZOOM;
}

export default function ParcelMap({ points, destination, delivered }: {
  points: RoutePoint[];
  destination?: City;
  delivered?: boolean;
}) {
  const { colors, scheme } = useTheme();
  const [width, setWidth] = useState(0);
  const [view, setView] = useState({ signature: "", zoomDelta: 0,
    pan: { x: 0, y: 0 } });
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [pulse] = useState(() => new Animated.Value(0));

  const stops = useMemo<Stop[]>(() => {
    const list: Stop[] = [];
    for (const pt of points) {
      if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
      if (list[list.length - 1]?.city === pt.city) continue;
      list.push({ city: pt.city, lat: pt.lat, lng: pt.lng, kind: "scan" });
    }
    if (list.length) {
      list[0].kind = list.length === 1 ? "current" : "origin";
      if (list.length > 1) list[list.length - 1].kind = "current";
    }
    if (destination && list[list.length - 1]?.city !== destination.name) {
      list.push({ city: destination.name, lat: destination.lat,
        lng: destination.lng, kind: "destination" });
    }
    return list;
  }, [points, destination]);

  // New scan arrived (hourly/manual refresh): refit so movement shows.
  const signature = stops.map((s) => s.city).join(">");
  if (view.signature !== signature) {
    setView({ signature, zoomDelta: 0, pan: { x: 0, y: 0 } });
  }
  const { zoomDelta, pan } = view;
  const setZoomDelta = (fn: (z: number) => number) =>
    setView((v) => ({ ...v, zoomDelta: fn(v.zoomDelta) }));
  const setPan = (next: { x: number; y: number }) =>
    setView((v) => ({ ...v, pan: next }));

  useEffect(() => {
    if (delivered) return;
    const loop = Animated.loop(Animated.timing(pulse,
      { toValue: 1, duration: 1600, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse, delivered]);

  const responder = PanResponder.create({
    // Only capture drags once zoomed in, so page scroll still works
    // when the map is at fit-to-route zoom.
    onMoveShouldSetPanResponder: (_, g) =>
      zoomDelta > 0 && Math.abs(g.dx) + Math.abs(g.dy) > 8,
    onPanResponderGrant: () => setPanStart(pan),
    onPanResponderMove: (_, g) => setPan({
      x: panStart.x + g.dx, y: panStart.y + g.dy }),
  });

  if (!stops.length) return null;

  const baseZoom = width ? fitZoom(stops, width) : 6;
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, baseZoom + zoomDelta));
  const projected = stops.map((s) => project(s.lat, s.lng, zoom));
  const cx = (Math.min(...projected.map((p) => p.x))
    + Math.max(...projected.map((p) => p.x))) / 2;
  const cy = (Math.min(...projected.map((p) => p.y))
    + Math.max(...projected.map((p) => p.y))) / 2;
  const toScreen = (p: { x: number; y: number }) => ({
    x: p.x - cx + width / 2 + pan.x,
    y: p.y - cy + HEIGHT / 2 + pan.y,
  });
  const screen = projected.map(toScreen);

  // Tiles covering the viewport (x wraps, y clamps).
  const tiles: { key: string; uri: string; left: number; top: number }[] = [];
  if (width) {
    const maxTile = 2 ** zoom;
    const originX = cx - width / 2 - pan.x, originY = cy - HEIGHT / 2 - pan.y;
    for (let tx = Math.floor(originX / TILE);
        tx <= Math.floor((originX + width) / TILE); tx++) {
      for (let ty = Math.floor(originY / TILE);
          ty <= Math.floor((originY + HEIGHT) / TILE); ty++) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrapped = ((tx % maxTile) + maxTile) % maxTile;
        tiles.push({
          key: `${zoom}/${tx}/${ty}`,
          uri: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`,
          left: tx * TILE - originX, top: ty * TILE - originY,
        });
      }
    }
  }

  const current = stops.find((s) => s.kind === "current");
  const labelFor = (s: Stop) =>
    s.kind === "current" ? `Now · ${s.city}`
    : s.kind === "destination" ? `To · ${s.city}` : s.city;

  return (
    <View
      style={[styles.wrap, { borderColor: colors.border,
        backgroundColor: scheme === "dark" ? "#0B0F12" : "#E8EEF0" }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel={current
        ? `Map. Parcel last scanned in ${current.city}. City-level location, not live GPS.`
        : "Map of parcel route cities."}
      {...responder.panHandlers}
    >
      {tiles.map((t) => (
        <Image key={t.key} source={{ uri: t.uri, cache: "force-cache" }}
          style={[styles.tile, { left: t.left, top: t.top }]}
          resizeMode="cover" fadeDuration={0} />
      ))}
      {scheme === "dark" && <View pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(2,6,8,0.52)" }]} />}

      {/* Route: solid through scanned cities, dotted to destination. */}
      {screen.slice(0, -1).map((a, i) => {
        const b = screen[i + 1];
        const toDest = stops[i + 1].kind === "destination";
        if (toDest) {
          return Array.from({ length: 9 }, (_, k) => {
            const t = (k + 1) / 10;
            return <View key={`dash-${i}-${k}`} pointerEvents="none"
              style={[styles.dashDot, { backgroundColor: colors.textMuted,
                left: a.x + (b.x - a.x) * t - 2,
                top: a.y + (b.y - a.y) * t - 2 }]} />;
          });
        }
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        return (
          <View key={`seg-${i}`} pointerEvents="none"
            style={[styles.segment, { width: len,
              left: (a.x + b.x) / 2 - len / 2, top: (a.y + b.y) / 2 - 2,
              backgroundColor: colors.accent,
              transform: [{ rotate: `${angle}rad` }] }]} />
        );
      })}

      {stops.map((s, i) => {
        const p = screen[i];
        const isCurrent = s.kind === "current";
        const showLabel = s.kind !== "scan";
        return (
          <View key={`${s.city}-${i}`} pointerEvents="none"
            style={[styles.markerWrap, { left: p.x - 60, top: p.y - 14 }]}>
            {showLabel && (
              <View style={[styles.label, { backgroundColor: colors.surface,
                borderColor: colors.border }]}>
                <GlassBackdrop />
                <Text style={[styles.labelText, { color: colors.text }]}
                  numberOfLines={1}>{labelFor(s)}</Text>
              </View>
            )}
            <View style={styles.markerCenter}>
              {isCurrent && !delivered && (
                <Animated.View style={[styles.pulse,
                  { borderColor: colors.accent,
                    opacity: pulse.interpolate(
                      { inputRange: [0, 1], outputRange: [0.7, 0] }),
                    transform: [{ scale: pulse.interpolate(
                      { inputRange: [0, 1], outputRange: [0.6, 2.1] }) }] }]} />
              )}
              <View style={[
                isCurrent ? styles.currentDot : styles.dot,
                { backgroundColor: isCurrent ? colors.accent : colors.surface,
                  borderColor: s.kind === "destination"
                    ? colors.textMuted : colors.accent },
              ]}>
                {isCurrent && <Ionicons name="cube" size={13}
                  color={colors.onAccent} />}
                {s.kind === "destination" && <Ionicons name="flag"
                  size={10} color={colors.textMuted} />}
              </View>
            </View>
          </View>
        );
      })}

      <View style={styles.zoomBox}>
        {([["add", 1], ["remove", -1]] as const).map(([icon, d]) => (
          <Pressable key={icon}
            accessibilityRole="button"
            accessibilityLabel={d > 0 ? "Zoom map in" : "Zoom map out"}
            onPress={() => {
              setZoomDelta((z) => Math.max(MIN_ZOOM - baseZoom,
                Math.min(MAX_ZOOM - baseZoom, z + d)));
              if (d < 0) setPan({ x: 0, y: 0 });
            }}
            style={({ pressed }) => [styles.zoomBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && { opacity: 0.7 }]}>
            <GlassBackdrop />
            <Ionicons name={icon} size={18} color={colors.text} />
          </Pressable>
        ))}
        {zoomDelta !== 0 && (
          <Pressable accessibilityRole="button" accessibilityLabel="Fit route on map"
            onPress={() => setView({ signature, zoomDelta: 0, pan: { x: 0, y: 0 } })}
            style={({ pressed }) => [styles.zoomBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && { opacity: 0.7 }]}>
            <GlassBackdrop />
            <Ionicons name="scan-outline" size={16} color={colors.text} />
          </Pressable>
        )}
      </View>

      <Pressable
        accessibilityRole="link"
        accessibilityLabel="OpenStreetMap copyright"
        onPress={() => Linking.openURL("https://www.openstreetmap.org/copyright")
          .catch(() => {})}
        style={[styles.attribution,
          { backgroundColor: scheme === "dark"
            ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.75)" }]}>
        <Text style={[styles.attributionText, { color: colors.textMuted }]}>
          © OpenStreetMap contributors
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: HEIGHT, borderRadius: 20, borderWidth: 1,
    overflow: "hidden", marginTop: 16 },
  tile: { position: "absolute", width: TILE, height: TILE },
  segment: { position: "absolute", height: 4, borderRadius: 2 },
  dashDot: { position: "absolute", width: 4, height: 4, borderRadius: 2 },
  markerWrap: { position: "absolute", width: 120, alignItems: "center" },
  markerCenter: { alignItems: "center", justifyContent: "center",
    width: 28, height: 28 },
  pulse: { position: "absolute", width: 26, height: 26, borderRadius: 13,
    borderWidth: 2 },
  currentDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2,
    alignItems: "center", justifyContent: "center", zIndex: 2 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2,
    alignItems: "center", justifyContent: "center", zIndex: 2 },
  label: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8,
    paddingVertical: 3, marginBottom: 4, overflow: "hidden", maxWidth: 118 },
  labelText: { fontSize: 11, fontWeight: "800" },
  zoomBox: { position: "absolute", right: 10, top: 10, gap: 8 },
  zoomBtn: { width: 36, height: 36, borderRadius: 12, borderWidth: 1,
    alignItems: "center", justifyContent: "center", overflow: "hidden" },
  attribution: { position: "absolute", right: 8, bottom: 8,
    borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  attributionText: { fontSize: 9, fontWeight: "600" },
});
