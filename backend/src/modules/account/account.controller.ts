import type { Request, Response } from "express";
import { action, body, query, intParam } from "@/utils/handlers";
import * as service from "./account.service";
import { requireUser } from "@/lib/auth";
import { readImageFile } from "../files/image-upload";

export const accountController = {
  /** POST /account/photo — set my profile photo (multipart field "file": a square image cropped in the browser). */
  async uploadPhoto(req: Request, res: Response) {
    const user = await requireUser();
    const image = await readImageFile(req);
    res.json(await service.setAvatar(user, image.filename, image.data));
  },
  removePhoto: action(() => service.removeAvatar()),
  updateProfile: action((req) => service.updateProfile(body(req))),
  changePassword: action((req) => service.changePassword(body(req))),
  changeEmail: action((req) => service.changeEmail(body(req))),
  confirmEmail: action((req) => service.confirmEmail(body(req))),
  startTwoFactor: action(() => service.startTwoFactor()),
  confirmTwoFactor: action((req) => service.confirmTwoFactor(body(req))),
  turnOffTwoFactor: action((req) => service.turnOffTwoFactor(body(req))),
  resendCode: action((req) => service.resendAccountCode(body(req))),
  signOutOtherDevices: action(() => service.signOutOtherDevices()),
  markAllNotificationsRead: action(() => service.markAllNotificationsRead()),
  deleteReadNotifications: action(() => service.deleteReadNotifications()),
  overview: query(async () => service.overview(await requireUser())),
  applications: query(async () => service.applications(await requireUser())),
  feedback: query(async () => service.feedback(await requireUser())),
  lostFound: query(async () => service.lostFound(await requireUser())),
  profile: query(async () => service.profile(await requireUser())),
  reports: query(async (req) => service.reports(await requireUser(), String(req.query.show ?? ""))),
  report: query(async (req) => service.report(await requireUser(), intParam(req))),
};
