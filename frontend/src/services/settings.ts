import "server-only";
import { cache } from "react";
import type { PublicSettings } from "@pawmap/shared/settings";
import { api } from "./api-client";

/** Site name, contact details and whether sign-ups are open (once per request). */
export const getPublicSettings = cache(() => api<PublicSettings>("/api/settings/public"));
