import type { Request, Response } from "express";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { action, body, parseBody, searchParams, query, queryRecord } from "@/utils/handlers";
import { badRequest } from "@/utils/http-error";
import * as service from "./records.service";
import { moveBody, recordIdText } from "./records.validation";

function recordId(req: Request) {
  const id = recordIdText.safeParse(req.params.id);
  if (!id.success) throw badRequest("Invalid record id");
  return id.data;
}

export const recordsController = {
  create: action((req) => service.createRecord(body(req))),
  update: action((req) => service.updateRecord(body(req))),
  move: action((req) => {
    const { lat, lng } = parseBody(moveBody, req, "Invalid coordinates");
    return service.moveRecord(recordId(req), lat, lng);
  }),
  setVerification: action((req) => service.setRecordVerification(body(req))),
  remove: action((req) => service.deleteRecord(recordId(req))),

  async popup(req: Request, res: Response) {
    res.json(await service.popup(recordId(req), await getCurrentUser()));
  },
  async position(req: Request, res: Response) {
    res.set("Cache-Control", "no-store").json(await service.position(recordId(req), await requireUser()));
  },
  async at(req: Request, res: Response) {
    res.json(await service.recordsAt(searchParams(req), await getCurrentUser()));
  },
  adminRecord: query(async (req) => service.adminRecord(recordId(req), await requireUser())),
  adminList: query(async (req) => service.adminList(queryRecord(req), await requireUser())),
};
