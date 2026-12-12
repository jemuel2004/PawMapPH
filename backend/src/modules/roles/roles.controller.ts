import { requireUser } from "@/lib/auth";
import { action, body, intParam, query } from "@/utils/handlers";
import * as service from "./roles.service";

export const rolesController = {
  list: query(() => service.list()),
  detail: query((req) => service.detail(intParam(req))),
  assignable: query(async () => service.assignable(await requireUser())),
  create: action((req) => service.saveRole(body(req), null)),
  update: action((req) => service.saveRole(body(req), intParam(req))),
  remove: action((req) => service.deleteRole(intParam(req))),
};
