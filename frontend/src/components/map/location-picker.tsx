"use client";

import { Marker, type GeoJSONSource, type Map as MapLibre } from "maplibre-gl";
import { Crosshair, LoaderCircle, MapPin, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAreas } from "@/components/forms/area-select";
import { PlaceSearch } from "@/components/forms/combobox";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { formatCoordinate } from "@pawmap/shared/format";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { locationError, MapCanvas } from "./map-canvas";
import { circle } from "./point-map";

type Located = {
  regionCode: string | null; provinceCode: string | null; cityCode: string | null; barangayCode: string | null;
  regionName: string | null; provinceName: string | null; cityName: string | null; barangayName: string | null;
  /** Street and nearby landmark from OpenStreetMap, when known. */
  street?: string | null; landmark?: string | null;
  outside?: boolean;
};

function pinElement() {
  const el = document.createElement("div");
  el.innerHTML = `<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.6 15.4 42 16 42.6a1.4 1.4 0 0 0 2 0C18.6 42 33 28.6 33 16.7 33 8 25.8 1 17 1Z" fill="#b8492a" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16.5" r="5.5" fill="#fff"/></svg>`;
  el.style.cursor = "grab";
  el.setAttribute("aria-label", "Selected location. Drag to adjust.");
  return el;
}

/**
 * Pick a point on the map. Fills hidden inputs with the coordinates and the
 * PSGC codes of the area (looked up with PostGIS), and lets the user correct
 * the barangay.
 */
export function LocationPicker({
  defaultValue,
  names = { lat: "latitude", lng: "longitude", region: "regionCode", province: "provinceCode", city: "cityCode", barangay: "barangayCode" },
  error,
  className,
}: {
  defaultValue?: { lat: number; lng: number } | null;
  names?: { lat: string; lng: string; region: string; province: string; city: string; barangay: string };
  error?: string;
  className?: string;
}) {
  const mapRef = useRef<MapLibre | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(defaultValue ?? null);
  const [area, setArea] = useState<Located | null>(null);
  const [locating, setLocating] = useState(false);
  // Each async result remembers the input it answers, so loading is derived, not toggled.
  const pointKey = point ? `${point.lat},${point.lng}` : null;
  const [lookedUp, setLookedUp] = useState<string | null>(null);
  const lookup = pointKey !== null && lookedUp !== pointKey;
  const [cityBarangays, setCityBarangays] = useState<{ city: string; list: { code: string; name: string }[] } | null>(null);
  const barangays = area?.cityCode && cityBarangays?.city === area.cityCode ? cityBarangays.list : [];
  const [barangay, setBarangay] = useState("");
  // A point or GPS fix chosen before the map finished loading is drawn once it has.
  const pending = useRef<{ lat: number; lng: number; accuracy: number | null } | null>(defaultValue ? { ...defaultValue, accuracy: null } : null);

  /** Shows how precise a GPS fix is; cleared as soon as the pin is moved by hand. */
  const showAccuracy = useCallback((lat: number, lng: number, meters: number | null) => {
    if (pending.current) pending.current.accuracy = meters;
    const src = mapRef.current?.getSource("pm-accuracy") as GeoJSONSource | undefined;
    src?.setData(
      meters && meters > 10
        ? { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circle(lng, lat, meters)] } }
        : { type: "FeatureCollection", features: [] },
    );
  }, []);

  const place = useCallback((lat: number, lng: number, fly = false) => {
    const map = mapRef.current;
    const rounded = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    setPoint(rounded);
    if (!map) {
      pending.current = { ...rounded, accuracy: null };
      return;
    }
    if (!markerRef.current) {
      markerRef.current = new Marker({ element: pinElement(), draggable: true, anchor: "bottom" })
        .setLngLat([lng, lat])
        .addTo(map);
      // MapLibre labels every marker "Map marker"; say what this one does.
      markerRef.current.getElement().setAttribute("aria-label", "Selected location. Drag to adjust.");
      markerRef.current.on("dragend", () => {
        const ll = markerRef.current!.getLngLat();
        showAccuracy(0, 0, null);
        setPoint({ lat: Number(ll.lat.toFixed(6)), lng: Number(ll.lng.toFixed(6)) });
      });
    } else {
      markerRef.current.setLngLat([lng, lat]);
    }
    if (fly) map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 16), duration: 800 });
  }, [showAccuracy]);

  // Reverse geocode whenever the point settles.
  useEffect(() => {
    if (!point || !pointKey) return;
    let alive = true;
    const t = setTimeout(() => {
      fetch(`/api/geo?op=address&lat=${point.lat}&lng=${point.lng}`)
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
  }, [point, pointKey]);

  useEffect(() => {
    const city = area?.cityCode;
    if (!city) return;
    fetchAreas("barangays", city)
      .then((list) => setCityBarangays({ city, list }))
      .catch(() => setCityBarangays({ city, list: [] }));
  }, [area?.cityCode]);

  const onReady = useCallback(
    (map: MapLibre) => {
      mapRef.current = map;
      map.getCanvas().style.cursor = "crosshair";
      map.addSource("pm-accuracy", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "pm-accuracy-fill", type: "fill", source: "pm-accuracy", paint: { "fill-color": "#2a78d6", "fill-opacity": 0.12 } });
      map.addLayer({ id: "pm-accuracy-line", type: "line", source: "pm-accuracy", paint: { "line-color": "#2a78d6", "line-width": 1.5, "line-opacity": 0.6 } });
      map.on("click", (e) => {
        showAccuracy(0, 0, null);
        place(e.lngLat.lat, e.lngLat.lng);
      });
      const early = pending.current;
      if (early) {
        place(early.lat, early.lng, true);
        showAccuracy(early.lat, early.lng, early.accuracy);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) {
      toast.warning("Your browser can't share its location. Tap the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        place(pos.coords.latitude, pos.coords.longitude, true);
        showAccuracy(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        if (!mapRef.current) pending.current = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (pos.coords.accuracy > 200) {
          toast.info("Your location is approximate", { description: `Accuracy is about ${Math.round(pos.coords.accuracy)} m. Drag the pin if needed.` });
        }
      },
      (err) => {
        setLocating(false);
        locationError(err);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const outside = area?.outside;
  return (
    <div className={cn("space-y-2", className)} data-field={names.lat}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <PlaceSearch
          className="flex-1"
          onSelect={(p) => {
            showAccuracy(0, 0, null);
            place(p.lat, p.lng, true);
          }}
        />
        <Button type="button" variant="secondary" onClick={useMyLocation} loading={locating}>
          {!locating && <Crosshair />} Use my location
        </Button>
      </div>
      <div className={cn("overflow-hidden rounded-lg border", error ? "border-danger" : "border-border")}>
        <MapCanvas
          className="h-72 sm:h-80"
          center={defaultValue ? [defaultValue.lng, defaultValue.lat] : undefined}
          zoom={defaultValue ? 16 : undefined}
          geolocate={false}
          basemaps
          onReady={onReady}
          ariaLabel="Location picker map. Click to place the pin."
        />
      </div>
      <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {!point ? (
          <span className="flex items-center gap-1.5 text-muted-foreground"><MapPin className="size-4" /> Tap the map, search a place, or use your location. Drag the pin to adjust.</span>
        ) : lookup ? (
          <span className="flex items-center gap-1.5 text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Finding the address…</span>
        ) : outside ? (
          <span className="flex items-center gap-1.5 text-danger-foreground"><TriangleAlert className="size-4" /> This point is outside the Philippines.</span>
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
        {point && <span className="tabular text-xs text-subtle-foreground">{formatCoordinate(point.lat, point.lng)}</span>}
      </div>
      {error && <p className="text-xs text-danger-foreground" role="alert">{error}</p>}
      {barangays.length > 0 && (
        <label className="block max-w-sm">
          <span className="mb-1 block text-xs text-muted-foreground">Barangay (correct it if the pin is near a boundary)</span>
          <Select value={barangay} onChange={(e) => setBarangay(e.target.value)} aria-label="Barangay">
            <option value="">Not sure</option>
            {barangays.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </Select>
        </label>
      )}
      <input type="hidden" name={names.lat} value={point?.lat ?? ""} />
      <input type="hidden" name={names.lng} value={point?.lng ?? ""} />
      <input type="hidden" name={names.region} value={area?.regionCode ?? ""} />
      <input type="hidden" name={names.province} value={area?.provinceCode ?? ""} />
      <input type="hidden" name={names.city} value={area?.cityCode ?? ""} />
      <input type="hidden" name={names.barangay} value={barangay} />
    </div>
  );
}
