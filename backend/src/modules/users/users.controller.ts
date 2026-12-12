import { requireUser } from "@/lib/auth";
import { action, body, parseBody, uuidParam, query, queryRecord } from "@/utils/handlers";
import * as service from "./users.service";
import { roleBody, sensitiveBody, statusBody } from "./users.validation";

export const usersController = {
  create: action((req) => service.createUser(body(req))),
  updateDetails: action((req) => service.updateUserDetails(body(req))),
  changeRole: action((req) => {
    const { role, shelterId } = parseBody(roleBody, req, "Choose a valid role");
    return service.changeUserRole(uuidParam(req), role, shelterId);
  }),
  setStatus: action((req) => {
    const { status, reason } = parseBody(statusBody, req, "Choose a valid status");
    return service.setUserStatus(uuidParam(req), status, reason);
  }),
  resetPassword: action((req) => service.resetUserPassword(uuidParam(req))),
  setSensitiveAccess: action((req) => service.setSensitiveAccess(uuidParam(req), parseBody(sensitiveBody, req).allowed)),
  adminList: query((req) => service.adminList(queryRecord(req))),
  adminUser: query(async (req) => service.adminUser(uuidParam(req), await requireUser())),
};
