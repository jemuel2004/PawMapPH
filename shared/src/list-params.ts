export type SearchParams = Record<string, string | string[] | undefined>;

/** Reads paging, sorting and search parameters with safe defaults. */
export function readListParams<S extends string>(
  sp: SearchParams,
  opts: { sorts: readonly S[]; defaultSort: S; defaultDir?: "asc" | "desc"; sizes?: number[] },
) {
  const get = (key: string) => {
    const v = sp[key];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s.trim() ? s.trim() : null;
  };
  const sizes = opts.sizes ?? [25, 50, 100];
  const page = Math.max(1, Math.min(100_000, Number.parseInt(get("page") ?? "1", 10) || 1));
  const sizeRaw = Number.parseInt(get("size") ?? "", 10);
  const size = sizes.includes(sizeRaw) ? sizeRaw : sizes[0];
  const sortRaw = get("sort");
  const sort = (opts.sorts as readonly string[]).includes(sortRaw ?? "") ? (sortRaw as S) : opts.defaultSort;
  const dirRaw = get("dir");
  const dir: "asc" | "desc" = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : (opts.defaultDir ?? "desc");
  return { page, size, offset: (page - 1) * size, sort, dir, q: get("q"), get };
}

/** A YYYY-MM-DD date that exists, or null. Anything else in a date filter is ignored. */
export function dateParam(v: string | null | undefined) {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v) ? v : null;
}

export function getParam(sp: SearchParams, key: string) {
  const v = sp[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : null;
}

/** Escapes LIKE wildcards in user search text. */
export function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
