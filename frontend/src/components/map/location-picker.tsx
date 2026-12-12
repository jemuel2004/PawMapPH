"use client";

import { Marker, type GeoJSONSource, type Map as MapLibre } from "maplibre-gl";
import { Crosshair, LoaderCircle, MapPin, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { fetchAreas } from "@/components/forms/area-select";
import { PlaceSearch } from "@/components/forms/combobox";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { useMyLocation } from "@/hooks/use-my-location";
import { formatCoordinate } from "@pawmap/shared/format";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { keepDrawn } from "./basemaps";
import { pinElement } from "./icons";
import { MapCanvas } from "./map-canvas";
import { circle } from "./point-map";

type Located = {
  regionCode: string | null; provinceCode: string | null; cityCode: string | null; barangayCode: string | null;
  regionName: string | null; provinceName: string | null; cityName: string | null; barangayName: string | null;
  /** Street and nearby landmark from OpenStreetMap, when known. */
  street?: string | null; landmark?: string | null;
  outside?: boolean;
};

const round = (degrees: number) => Number(degrees.toFixed(6));

/**
 * Pick a point on the map. Sends `latitude` and `longitude` with the form, and shows the address
 * found for them.
 */
export function LocationPicker({
  defaultValue,
  askBarangay = false,
  error,
  className,
}: {
  defaultValue?: { lat: number; lng: number } | null;
  /** Let the person correct the barangay, which is sent as `barangayCode`. */
  askBarangay?: boolean;
  error?: string;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  /** `fly`: the map goes there, for a place that wasn't picked on the map itself. */
  const [pin, setPin] = useState<{ lat: number; lng: number; accuracy?: number; fly?: boolean } | null>(defaultValue ?? null);
  const [area, setArea] = useState<Located | null>(null);
  const { locating, locate, cancel: stopLocating } = useMyLocation();
  // Each async result remembers the input it answers, so loading is derived, not toggled.
  const pointKey = pin && `${pin.lat},${pin.lng}`;
  const [lookedUp, setLookedUp] = useState<string | null>(null);
  const lookup = pointKey !== null && lookedUp !== pointKey;
  const [cityBarangays, setCityBarangays] = useState<{ city: string; list: { code: string; name: string }[] } | null>(null);
  const barangays = area?.cityCode && cityBarangays?.city === area.cityCode ? cityBarangays.list : [];
  const [barangay, setBarangay] = useState("");

  /** Where the person puts the pin wins over a device location that is still being looked up. */
  const placeByHand = useCallback((lat: number, lng: number, fly = false) => {
    stopLocating();
    setPin({ lat: round(lat), lng: round(lng), fly });
  }, [stopLocating]);
  const placeAtMe = () =>
    locate(({ lat, lng, accuracy }) => {
      setPin({ lat: round(lat), lng: round(lng), accuracy, fly: true });
      if (accuracy > 200) {
        toast.info("Your location is approximate", { description: `Accuracy is about ${Math.round(accuracy)} m. Drag the pin if needed.` });
      }
    });

  const markerRef = useRef<Marker | null>(null);
  useEffect(() => {
    if (!map) return;
    const marker = new Marker({ element: pinElement(), draggable: true, anchor: "bottom" });
    marker.getElement().style.cursor = "grab";
    marker.on("dragend", () => {
      const { lat, lng } = marker.getLngLat();
      placeByHand(lat, lng);
    });
    markerRef.current = marker;
    return () => void marker.remove();
  }, [map, placeByHand]);

  useEffect(() => {
    const marker = markerRef.current;
    if (!map || !marker || !pin) return;
    marker.setLngLat([pin.lng, pin.lat]);
    if (!marker.getElement().isConnected) marker.addTo(map);
    // MapLibre labels every marker "Map marker"; say what this one does.
    marker.getElement().setAttribute("aria-label", "Selected location. Drag to adjust.");
    if (pin.fly) map.flyTo({ center: [pin.lng, pin.lat], zoom: Math.max(map.getZoom(), 16), duration: 800 });
    // A circle shows how precise the device's location is, until the pin is moved by hand.
    const circles = pin.accuracy && pin.accuracy > 10 ? [circle(pin.lng, pin.lat, pin.accuracy)] : [];
    return keepDrawn(map, () =>
      (map.getSource("pm-accuracy") as GeoJSONSource).setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: circles } }),
    );
  }, [map, pin]);

  // Reverse geocode whenever the point settles.
  useEffect(() => {
    if (!pointKey) return;
    const [lat, lng] = pointKey.split(",");
    let alive = true;
    const t = setTimeout(() => {
      fetch(`/api/geo?op=address&lat=${lat}&lng=${lng}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: Located) => {
          if (!alive) return;
          setArea(d);
          setBarangay(d.barangayCode ?? "");
        })
        .catch(() => alive && setArea(null))
        .finally(() => alive && setLookedUp(pointKey));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [pointKey]);

  useEffect(() => {
    const city = area?.cityCode;
    if (!askBarangay || !city) return;
    fetchAreas("barangays", city)
      .then((list) => setCityBarangays({ city, list }))
      .catch(() => setCityBarangays({ city, list: [] }));
  }, [askBarangay, area?.cityCode]);

  const onReady = useCallback(
    (map: MapLibre) => {
      map.getCanvas().style.cursor = "crosshair";
      map.addSource("pm-accuracy", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "pm-accuracy-fill", type: "fill", source: "pm-accuracy", paint: { "fill-color": "#2a78d6", "fill-opacity": 0.12 } });
      map.addLayer({ id: "pm-accuracy-line", type: "line", source: "pm-accuracy", paint: { "line-color": "#2a78d6", "line-width": 1.5, "line-opacity": 0.6 } });
      map.on("click", (e) => placeByHand(e.lngLat.lat, e.lngLat.lng));
      // With a keyboard: the arrow keys move the map, Enter puts the pin in its middle.
      map.getCanvas().addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        placeByHand(map.getCenter().lat, map.getCenter().lng);
      });
      setMap(map);
      return () => setMap(null);
    },
    [placeByHand],
  );

  const outside = area?.outside;
  const errorId = useId();
  return (
    <div role="group" aria-label="Location" aria-describedby={error ? errorId : undefined} className={cn("space-y-2", className)} data-field="latitude">
      <div className="flex flex-col gap-2 sm:flex-row">
        <PlaceSearch
          className="flex-1"
          onSelect={(p) => placeByHand(p.lat, p.lng, true)}
        />
        <Button type="button" variant="secondary" onClick={placeAtMe} loading={locating}>
          {!locating && <Crosshair />} Use my location
        </Button>
      </div>
      <div ref={frameRef} className={cn("h-72 overflow-hidden rounded-lg border sm:h-80", error ? "border-danger" : "border-border")}>
        <MapCanvas
          className="h-full"
          center={defaultValue ? [defaultValue.lng, defaultValue.lat] : undefined}
          zoom={defaultValue ? 16 : undefined}
          geolocate={false}
          embedded
          fullscreen={frameRef}
          basemaps
          onReady={onReady}
          ariaLabel="Map for choosing the location. Click to place the pin, or move the map with the arrow keys and press Enter to place it in the middle."
        />
      </div>
      <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {!pin ? (
          <span className="flex items-center gap-1.5 text-muted-foreground"><MapPin className="size-4 shrink-0" /> Tap the map, search a place, or use your location. Drag the pin to adjust.</span>
        ) : lookup ? (
          <span className="flex items-center gap-1.5 text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Finding the address…</span>
        ) : outside ? (
          <span className="flex items-center gap-1.5 text-danger-foreground"><TriangleAlert className="size-4 shrink-0" /> This point is outside the Philippines.</span>
        ) : (
          <span className="flex min-w-0 items-start gap-1.5">
            <MapPin className="mt-0.5 size-4 shrink-0 text-accent" />
            <span className="min-w-0">
              {(area?.landmark || area?.street) && (
                <span className="block font-medium">{[area?.landmark, area?.street].filter(Boolean).join(", ")}</span>
              )}
              <span className={cn("block", (area?.landmark || area?.street) && "text-muted-foreground")}>
                {[area?.barangayName && `Brgy. ${area.barangayName}`, area?.cityName, area?.provinceName].filter(Boolean).join(", ") || "Area not identified"}
              </span>
            </span>
          </span>
        )}
        {pin && <span className="tabular text-xs text-subtle-foreground">{formatCoordinate(pin.lat, pin.lng)}</span>}
      </div>
      {error && <p id={errorId} className="text-xs font-medium text-danger-foreground" role="alert">{error}</p>}
      {barangays.length > 0 && (
        <label className="block max-w-sm">
          <span className="mb-1 block text-xs text-muted-foreground">Barangay (correct it if the pin is near a boundary)</span>
          {/* While a moved pin is looked up, the barangay shown is still the old one, so it isn't sent. */}
          <Select name="barangayCode" value={barangay} onChange={(e) => setBarangay(e.target.value)} disabled={lookup}>
            <option value="">Not sure</option>
            {barangays.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </Select>
        </label>
      )}
      <input type="hidden" name="latitude" value={pin?.lat ?? ""} />
      <input type="hidden" name="longitude" value={pin?.lng ?? ""} />
    </div>
  );
}
