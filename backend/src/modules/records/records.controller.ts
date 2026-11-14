import type { Request, Response } from "express";
import { getCurrentUser } from "@/lib/auth";
import { action, body, parseBody, searchParams, query, intParam, queryRecord } from "@/utils/handlers";
import { badRequest } from "@/utils/http-error";
import * as service from "./records.service";
import { moveBody } from "./records.validation";

/** Record ids are bigints, kept as strings. */
function recordId(req: Request) {
  const id = String(req.params.id ?? "");
  if (!/^\d+$/.test(id)) throw badRequest("Invalid record id");
  return id;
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
    res.set("Cache-Control", "no-store").json(await service.position(recordId(req)));
  },
  async at(req: Request, res: Response) {
    res.json(await service.recordsAt(searchParams(req), await getCurrentUser()));
  },
  adminRecord: query((req) => service.adminRecord(intParam(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
};
