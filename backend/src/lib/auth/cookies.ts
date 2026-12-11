import { env } from "@/config/environment";

/** Secure cookies are only sent over HTTPS, so they are used when the site is served that way. */
export const secureCookies = () => env.APP_URL.startsWith("https://");
