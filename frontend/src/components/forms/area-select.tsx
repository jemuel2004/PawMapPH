"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/form-controls";
import { cn } from "@/utils";

type Option = { code: string; name: string };
type Level = "regions" | "provinces" | "cities" | "barangays";

const memo = new Map<string, Promise<Option[]>>();

export function fetchAreas(level: Level, parent?: string | null) {
  const key = `${level}:${parent ?? ""}`;
  if (!memo.has(key)) {
    const qs = new URLSearchParams({ op: "areas", level, ...(parent ? { parent } : {}) });
    memo.set(
      key,
      fetch(`/api/geo?${qs}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .catch((e) => {
          memo.delete(key);
          throw e;
        }),
    );
  }
  return memo.get(key)!;
}

function useOptions(level: Level, parent: string | null | undefined, enabled: boolean) {
  // Results are stored with the request they answer; anything else is still loading.
  const key = enabled ? `${level}:${parent ?? ""}` : null;
  const [result, setResult] = useState<{ key: string; options: Option[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    fetchAreas(level, parent)
      .then((o) => alive && setResult({ key, options: o }))
      .catch(() => alive && setResult({ key, options: [] }));
    return () => {
      alive = false;
    };
  }, [key, level, parent]);
  const current = key !== null && result?.key === key;
  return { options: current ? result.options : [], loading: key !== null && !current };
}

export type AreaValue = { region: string; province: string; city: string; barangay: string };

/**
 * Cascading Region → Province → City/Municipality → Barangay selects backed by
 * the PSGC tables. Controlled; emits the whole value on any change.
 */
export function AreaSelect({
  value,
  onChange,
  depth = "barangay",
  names,
  className,
  compact,
  disabled,
}: {
  value: AreaValue;
  onChange: (v: AreaValue) => void;
  depth?: "province" | "city" | "barangay";
  /** When set, renders hidden inputs with these names for form submission. */
  names?: Partial<Record<keyof AreaValue, string>>;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const regions = useOptions("regions", null, true);
  const provinces = useOptions("provinces", value.region || null, Boolean(value.region));
  const cities = useOptions("cities", value.province || null, depth !== "province" && Boolean(value.province));
  const barangays = useOptions("barangays", value.city || null, depth === "barangay" && Boolean(value.city));

  // In a form one is chosen; as a filter, leaving it open means every one.
  const none = (one: string, all: string) => (names ? `Choose a ${one}` : `All ${all}`);
  const cls = cn("grid gap-2", compact ? "grid-cols-1" : "sm:grid-cols-2", className);
  return (
    <div className={cls}>
      <Select aria-label="Region" disabled={disabled} value={value.region} onChange={(e) => onChange({ region: e.target.value, province: "", city: "", barangay: "" })}>
        <option value="">{none("region", "regions")}</option>
        {regions.options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
      </Select>
      <Select
        aria-label="Province"
        disabled={disabled || !value.region || provinces.loading}
        value={value.province}
        onChange={(e) => onChange({ ...value, province: e.target.value, city: "", barangay: "" })}
      >
        <option value="">{provinces.loading ? "Loading…" : value.region ? none("province", "provinces") : "Choose a region first"}</option>
        {provinces.options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
      </Select>
      {depth !== "province" && (
        <Select
          aria-label="City or municipality"
          disabled={disabled || !value.province || cities.loading}
          value={value.city}
          onChange={(e) => onChange({ ...value, city: e.target.value, barangay: "" })}
        >
          <option value="">{cities.loading ? "Loading…" : value.province ? none("city or municipality", "cities and municipalities") : "Choose a province first"}</option>
          {cities.options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
        </Select>
      )}
      {depth === "barangay" && (
        <Select
          aria-label="Barangay"
          disabled={disabled || !value.city || barangays.loading}
          value={value.barangay}
          onChange={(e) => onChange({ ...value, barangay: e.target.value })}
        >
          <option value="">{barangays.loading ? "Loading…" : value.city ? none("barangay", "barangays") : "Choose a city first"}</option>
          {barangays.options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
        </Select>
      )}
      {names && (
        <>
          {names.region && <input type="hidden" name={names.region} value={value.region} />}
          {names.province && <input type="hidden" name={names.province} value={value.province} />}
          {names.city && <input type="hidden" name={names.city} value={value.city} />}
          {names.barangay && <input type="hidden" name={names.barangay} value={value.barangay} />}
        </>
      )}
    </div>
  );
}
