import { z } from "zod";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { claimAttachments } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { FEEDBACK_ISSUE_LABELS, FEEDBACK_STATUS_LABELS, FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";
import { sql, takeTurns } from "@/config/database";
import { notify } from "@/lib/notify";
import { enumOf, idList, optionalText, requiredText } from "@pawmap/shared/validation";
import { readListParams } from "@pawmap/shared/list-params";

export async function submitFeedback(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("corrections.create");
  const parsed = parseInput(
    z.object({
      targetType: enumOf(FEEDBACK_TARGET_LABELS, "what this is about"),
      targetId: optionalText(40),
      targetLabel: optionalText(200),
      issueType: enumOf(FEEDBACK_ISSUE_LABELS, "the kind of problem"),
      message: requiredText("Details", 2000, 10),
      suggestion: optionalText(1000),
      photoIds: idList,
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const row = await sql.begin(async (tx) => {
      await takeTurns(tx, `feedback:${user.id}`);
      const [{ n, again }] = await tx<{ n: number; again: boolean }[]>`
        SELECT count(*)::int AS n,
               coalesce(bool_or(message = ${d.message} AND target_type = ${d.targetType} AND created_at > now() - interval '10 minutes'), false) AS again
          FROM feedback_reports WHERE user_id = ${user.id} AND created_at > now() - interval '1 day'`;
      if (again) throw refuse("You already sent this report. You can follow it under My feedback.");
      if (n >= 20) throw refuse("You've sent a lot of reports today. Thank you! Please continue tomorrow.");
      const [row] = await tx<{ id: number; reference_code: string }[]>`
        INSERT INTO feedback_reports (user_id, target_type, target_id, target_label, issue_type, message, suggested_correction)
        VALUES (${user.id}, ${d.targetType}, ${d.targetType === "general" ? null : d.targetId}, ${d.targetLabel}, ${d.issueType},
                ${d.message}, ${d.suggestion})
        RETURNING id, reference_code`;
      await claimAttachments(d.photoIds, "feedback", row.id, user.id, tx);
      return row;
    });
    await audit({ actor: user, action: "feedback.submitted", entityType: "feedback", entityId: row.id, summary: `Reported "${FEEDBACK_ISSUE_LABELS[d.issueType]}" on ${d.targetLabel ?? FEEDBACK_TARGET_LABELS[d.targetType]}` });
    return { ok: true, message: `Thanks! We'll review report ${row.reference_code} and let you know what we changed.`, redirect: "/account/feedback" };
  } catch (err) {
    return unexpected(err, "submitFeedback");
  }
}

export async function respondToFeedback(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("feedback.edit");
  const parsed = parseInput(
    z.object({
      id: z.coerce.number().int().positive(),
      status: enumOf(FEEDBACK_STATUS_LABELS, "a status"),
      response: optionalText(1500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if ((d.status === "resolved" || d.status === "dismissed") && !d.response) {
    return fail("Write a short response so the person knows what happened.", { response: "A response is required to close a report" });
  }
  const f = await sql.begin(async (tx) => {
    const [f] = await tx<{ id: number; user_id: string | null; reference_code: string; status: string; admin_response: string | null }[]>`
      SELECT id, user_id, reference_code, status, admin_response FROM feedback_reports WHERE id = ${d.id} FOR UPDATE`;
    if (!f) throw refuse("Report not found.");
    if (f.status === d.status && (!d.response || d.response === f.admin_response)) {
      throw conflict(`${f.reference_code} is already ${FEEDBACK_STATUS_LABELS[d.status].toLowerCase()}.`);
    }
    await tx`
      UPDATE feedback_reports SET status = ${d.status}, admin_response = coalesce(${d.response}, admin_response),
             handled_by = ${user.id}, handled_at = now()
       WHERE id = ${f.id}`;
    if (d.response && (d.status === "resolved" || d.status === "dismissed")) {
      await notify("feedback.updated", [f.user_id], { ref: f.reference_code, response: d.response }, "/account/feedback", tx);
    }
    return f;
  });
  await audit({ actor: user, action: "feedback.updated", entityType: "feedback", entityId: f.id, summary: `Marked feedback ${f.reference_code} as ${FEEDBACK_STATUS_LABELS[d.status].toLowerCase()}` });
  return { ok: true, message: `Feedback ${f.reference_code} updated.` };
}

/** Data for /admin/feedback. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const status = p.get("status") ?? "open";
  const target = p.get("target");
  const where = sql`TRUE
    ${status !== "all" ? sql`AND f.status = ${status}` : sql``}
    ${target && target in FEEDBACK_TARGET_LABELS ? sql`AND f.target_type = ${target}` : sql``}`;
  const [rows, [{ total }], counts] = await Promise.all([
    sql<{ id: number; reference_code: string; target_type: string; target_id: string | null; target_label: string | null; issue_type: string; message: string; suggested_correction: string | null; status: string; admin_response: string | null; created_at: Date; reporter: string | null; photos: string[] }[]>`
      SELECT f.id, f.reference_code, f.target_type, f.target_id, f.target_label, f.issue_type, f.message, f.suggested_correction,
             f.status, f.admin_response, f.created_at, u.full_name AS reporter,
             coalesce((SELECT array_agg(a.id::text) FROM attachments a WHERE a.entity_type = 'feedback' AND a.entity_id = f.id::text), '{}') AS photos
        FROM feedback_reports f LEFT JOIN users u ON u.id = f.user_id
       WHERE ${where} ORDER BY f.created_at DESC LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM feedback_reports f WHERE ${where}`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM feedback_reports GROUP BY status`,
  ]);
  return { rows, total, counts };
}
