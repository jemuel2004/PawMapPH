import type { Request, Response } from "express";
import { getCurrentUser } from "@/lib/auth";
import { subscribeToMapChanges } from "@/lib/realtime";
import { badRequest, notFound } from "@/utils/http-error";
import { parseQuery, searchParams } from "@/utils/handlers";
import * as service from "./map.service";
import { nearestQuery } from "./map.validation";

export const mapController = {
  async tile(req: Request, res: Response) {
    const z = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(String(req.params.y).replace(/\.(pbf|mvt)$/, ""));
    if (![z, x, y].every(Number.isInteger) || z < 0 || z > 22 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
      throw badRequest("Invalid tile coordinates");
    }
    const params = searchParams(req);
    const user = params.get("precise") === "1" ? await getCurrentUser() : null;
    const { tile, precise } = await service.observationTile(z, x, y, params, user);
    res
      .set("Content-Type", "application/vnd.mapbox-vector-tile")
      .set("Cache-Control", precise ? "private, no-store" : "public, max-age=300, stale-while-revalidate=600")
      .send(Buffer.from(tile));
  },

  async count(req: Request, res: Response) {
    res.set("Cache-Control", "public, max-age=120").json({ count: await service.observationCount(searchParams(req)) });
  },

  async layer(req: Request, res: Response) {
    const name = String(req.params.layer) as service.Layer;
    if (!service.LAYERS.includes(name)) throw notFound("Unknown layer");
    const { geojson, precise } = await service.layer(name, searchParams(req), await getCurrentUser());
    res.set("Cache-Control", precise ? "private, no-store" : "public, max-age=60").json(geojson);
  },

  /** GET /map/nearest?lat=&lng=&limit= — closest shelters, vet services and open rescue cases. */
  async nearest(req: Request, res: Response) {
    const { lat, lng, limit } = parseQuery(nearestQuery, req, "Invalid location");
    res.set("Cache-Control", "private, no-store").json(await service.nearest(lat, lng, await getCurrentUser(), limit));
  },

  /** GET /map/stream — Server-Sent Events naming each map layer that changed, so open maps reload it. */
  async stream(req: Request, res: Response) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write("event: ready\ndata: {}\n\n");
    const unsubscribe = await subscribeToMapChanges((layer) => {
      if ((service.LAYERS as readonly string[]).includes(layer)) res.write(`event: change\ndata: ${JSON.stringify({ layer })}\n\n`);
    });
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => {
      clearInterval(ping);
      unsubscribe();
    });
  },
};
