import {
  Ban,
  BadgeCheck,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Hourglass,
  LoaderCircle,
  MapPinX,
  ShieldAlert,
  Siren,
  Truck,
  UserCheck,
  TriangleAlert,
  Pause,
  Heart,
  Archive,
} from "lucide-react";
import type { ReactNode } from "react";
import { Badge, type Tone } from "@/components/ui/badge";
import {
  ANIMAL_STATUS_LABELS,
  APPLICATION_STATUS_LABELS,
  FEEDBACK_STATUS_LABELS,
  IMPORT_STATUS_LABELS,
  IUCN_LABELS,
  LF_STATUS_LABELS,
  LISTING_STATUS_LABELS,
  RECORD_VERIFICATION_LABELS,
  RESCUE_STATUS_LABELS,
  URGENCY_LABELS,
  USER_STATUS_LABELS,
  VERIFICATION_LABELS,
  CONDITION_LABELS,
  DUPLICATE_STATUS_LABELS,
} from "@pawmap/shared/constants";
import { labelOf } from "@/utils";

type Spec = { tone: Tone; icon?: ReactNode };

function make<K extends string>(labels: Record<K, string>, specs: Record<K, Spec>) {
  return function StatusBadge({ value, className }: { value: K | string | null | undefined; className?: string }) {
    if (!value) return null;
    const spec = specs[value as K] ?? { tone: "neutral" as Tone };
    return (
      <Badge tone={spec.tone} icon={spec.icon} className={className}>
        {labelOf(labels, value)}
      </Badge>
    );
  };
}

export const RescueStatusBadge = make(RESCUE_STATUS_LABELS, {
  pending: { tone: "warning", icon: <Clock /> },
  approved: { tone: "info", icon: <CircleCheck /> },
  rejected: { tone: "neutral", icon: <CircleX /> },
  assigned: { tone: "info", icon: <UserCheck /> },
  accepted: { tone: "primary", icon: <UserCheck /> },
  in_progress: { tone: "primary", icon: <Truck /> },
  resolved: { tone: "success", icon: <CircleCheck /> },
  unable_to_locate: { tone: "serious", icon: <MapPinX /> },
  cancelled: { tone: "neutral", icon: <Ban /> },
});

export const UrgencyBadge = make(URGENCY_LABELS, {
  low: { tone: "neutral", icon: <CircleDashed /> },
  medium: { tone: "warning", icon: <Clock /> },
  high: { tone: "serious", icon: <TriangleAlert /> },
  critical: { tone: "danger", icon: <Siren /> },
});

export const VerificationBadge = make(VERIFICATION_LABELS, {
  pending: { tone: "neutral", icon: <Hourglass /> },
  verified: { tone: "success", icon: <BadgeCheck /> },
  rejected: { tone: "danger", icon: <CircleX /> },
  suspended: { tone: "danger", icon: <Ban /> },
});

export const RecordVerificationBadge = make(RECORD_VERIFICATION_LABELS, {
  unverified: { tone: "neutral" },
  verified: { tone: "success", icon: <BadgeCheck /> },
  flagged: { tone: "warning", icon: <TriangleAlert /> },
  rejected: { tone: "danger", icon: <CircleX /> },
});

export const ApplicationStatusBadge = make(APPLICATION_STATUS_LABELS, {
  submitted: { tone: "info", icon: <Clock /> },
  under_review: { tone: "warning", icon: <Hourglass /> },
  interview: { tone: "primary", icon: <UserCheck /> },
  approved: { tone: "success", icon: <CircleCheck /> },
  rejected: { tone: "neutral", icon: <CircleX /> },
  withdrawn: { tone: "neutral", icon: <Ban /> },
  completed: { tone: "success", icon: <Heart /> },
});

export const ListingStatusBadge = make(LISTING_STATUS_LABELS, {
  draft: { tone: "neutral" },
  published: { tone: "success", icon: <CircleCheck /> },
  paused: { tone: "warning", icon: <Pause /> },
  closed: { tone: "neutral", icon: <Archive /> },
});

export const AnimalStatusBadge = make(ANIMAL_STATUS_LABELS, {
  in_care: { tone: "info" },
  available: { tone: "success", icon: <Heart /> },
  reserved: { tone: "warning", icon: <Clock /> },
  adopted: { tone: "primary", icon: <CircleCheck /> },
  transferred: { tone: "neutral" },
  returned_to_owner: { tone: "neutral" },
  deceased: { tone: "neutral" },
});

export const ConditionBadge = make(CONDITION_LABELS, {
  healthy: { tone: "success" },
  minor_issues: { tone: "warning" },
  under_treatment: { tone: "serious" },
  critical: { tone: "danger", icon: <Siren /> },
  recovering: { tone: "info" },
  special_needs: { tone: "primary" },
});

export const LostFoundStatusBadge = make(LF_STATUS_LABELS, {
  pending: { tone: "warning", icon: <Clock /> },
  active: { tone: "info" },
  reunited: { tone: "success", icon: <Heart /> },
  closed: { tone: "neutral", icon: <Archive /> },
  rejected: { tone: "neutral", icon: <CircleX /> },
});

export const ImportStatusBadge = make(IMPORT_STATUS_LABELS, {
  queued: { tone: "neutral", icon: <Clock /> },
  running: { tone: "info", icon: <LoaderCircle className="animate-spin" /> },
  completed: { tone: "success", icon: <CircleCheck /> },
  completed_with_errors: { tone: "warning", icon: <TriangleAlert /> },
  failed: { tone: "danger", icon: <CircleX /> },
  cancelled: { tone: "neutral", icon: <Ban /> },
});

export const FeedbackStatusBadge = make(FEEDBACK_STATUS_LABELS, {
  open: { tone: "warning", icon: <Clock /> },
  in_review: { tone: "info", icon: <Hourglass /> },
  resolved: { tone: "success", icon: <CircleCheck /> },
  dismissed: { tone: "neutral", icon: <CircleX /> },
});

export const UserStatusBadge = make(USER_STATUS_LABELS, {
  active: { tone: "success" },
  suspended: { tone: "danger", icon: <ShieldAlert /> },
  deactivated: { tone: "neutral" },
});

export const DuplicateStatusBadge = make(DUPLICATE_STATUS_LABELS, {
  pending: { tone: "warning", icon: <Clock /> },
  merged: { tone: "primary", icon: <CircleCheck /> },
  dismissed: { tone: "neutral", icon: <CircleX /> },
});

const IUCN_TONE: Record<string, Tone> = {
  EX: "neutral", EW: "danger", CR: "danger", EN: "serious", VU: "warning", NT: "info", LC: "success", DD: "neutral", NE: "neutral",
};

/** IUCN Red List category: code plus label, never color alone. */
export function IucnBadge({ value, short }: { value: string | null | undefined; short?: boolean }) {
  if (!value) return null;
  return (
    <Badge tone={IUCN_TONE[value] ?? "neutral"}>
      <span className="font-semibold">{value}</span>
      {!short && <span className="font-normal"> · {labelOf(IUCN_LABELS, value)}</span>}
    </Badge>
  );
}
