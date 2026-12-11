import { getCurrentUser } from "@/lib/auth";
import { action, body, query } from "@/utils/handlers";
import * as service from "./auth.service";

export const authController = {
  login: action((req) => service.login(body(req))),
  register: action((req) => service.register(body(req))),
  logout: action(() => service.logout()),
  /** `{ user }`: the signed-in user, or null for visitors (never an error, so pages can render for everyone). */
  me: query(async () => ({ user: await getCurrentUser() })),
  challenge: query(() => service.challenge()),
  verify: action((req) => service.verifyCode(body(req))),
  resend: action(() => service.resendLoginCode()),
  cancel: action(() => service.cancelSignIn()),
};
