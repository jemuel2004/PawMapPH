import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { corsOrigins, env } from "@/config/environment";
import { sql } from "@/config/database";
import { errorHandler, notFoundHandler } from "@/middleware/error-handler";
import { requestContext } from "@/middleware/request-context";
import { apiRouter } from "@/modules";

function trustProxy(value: string) {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

/** The API answers with data and pictures only, so a browser showing an answer by itself may run nothing in it. */
function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  next();
}

/** Browsers say which site a request comes from. A page of another site may not change anything here. */
function refuseCrossSite(req: Request, res: Response, next: NextFunction) {
  const from = req.get("sec-fetch-site");
  const reads = ["GET", "HEAD", "OPTIONS"].includes(req.method);
  if (reads || !from || from === "same-origin" || from === "none" || corsOrigins.includes(req.get("origin") ?? "")) return next();
  res.status(403).json({ error: "This request came from another website, so it was refused.", code: "cross_site" });
}

/** Lets listed browser origins call the API directly with cookies. */
function cors(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("origin");
  if (origin && corsOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", req.get("access-control-request-headers") ?? "content-type");
      res.status(204).end();
      return;
    }
  }
  next();
}

/** PostgreSQL text can't hold the NUL character, which only arrives from broken or hostile clients. */
const withoutNul = (_key: string, value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "") : value);

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy(env.TRUST_PROXY));
  app.use(securityHeaders);
  if (corsOrigins.length) app.use(cors);
  app.use(refuseCrossSite);
  app.use(express.json({ limit: "2mb", reviver: withoutNul }));
  app.use(cookieParser());
  app.use(requestContext);

  /** Liveness and database check for load balancers and the deploy pipeline. */
  app.get("/api/health", async (_req, res) => {
    const started = Date.now();
    await sql`SELECT 1`;
    res.json({ status: "ok", database: "ok", latencyMs: Date.now() - started });
  });

  app.use("/api", apiRouter);
  app.use("/api", notFoundHandler);
  app.use(errorHandler);
  return app;
}
