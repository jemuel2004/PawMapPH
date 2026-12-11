import type { RescueStatus, Role, UserStatus } from "./constants";
import type { Bucket, Period } from "./analytics";
import type { Permission } from "./permissions";

/** The signed-in user as the backend reports it (GET /api/auth/me). */
export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  /** The kind of account, which decides the area they work in. */
  role: Role;
  /** The name shown for what they do, e.g. "Rescue coordinator". */
  roleName: string;
  /** What they may do (see permissions.ts). Read again on every request. */
  permissions: Permission[];
  status: UserStatus;
  shelterId: string | null;
  canViewSensitive: boolean;
  mustChangePassword: boolean;
  /** Profile photo, or null to show initials. */
  avatarUrl: string | null;
};

/** A one-time code this browser still has to enter (GET /api/auth/challenge). */
export type CodeChallenge = {
  purpose: "login" | "two_factor" | "email_change";
  /** Where the code was sent. */
  email: string;
  /** Seconds until another code can be asked for. */
  resendIn: number;
  /** No mail server in development: the code is in the API's terminal window instead of an inbox. */
  preview: boolean;
};

/** Error body returned by the API for failed requests that aren't form actions. */
export type ApiErrorBody = { error: string; code?: string };

// --- Response shapes shared by the API and the web app ---------------------

/** Returned by the adoption queries. */
export type ListingDetail = {
  id: number;
  status: string;
  headline: string;
  story: string;
  adoption_fee: string;
  requirements: string | null;
  published_at: Date | null;
  animal_id: number;
  name: string;
  animal_type: string;
  breed: string | null;
  sex: string;
  age_group: string;
  size: string | null;
  color: string | null;
  weight_kg: string | null;
  condition: string;
  vaccinated: boolean;
  neutered: boolean;
  dewormed: boolean;
  temperament: string | null;
  good_with_kids: boolean | null;
  good_with_dogs: boolean | null;
  good_with_cats: boolean | null;
  animal_status: string;
  intake_date: string;
  shelter_id: string;
  shelter_name: string;
  shelter_slug: string;
  shelter_type: string;
  shelter_verified: boolean;
  shelter_phone: string | null;
  shelter_email: string | null;
  shelter_hours: string | null;
  shelter_place: string | null;
  photos: string[];
};

/** Returned by the lostfound queries. */
export type LostFoundRow = {
  id: number;
  reference_code: string;
  kind: "lost" | "found";
  reporter_id: string;
  reporter_name: string;
  pet_name: string | null;
  animal_type: string;
  breed: string | null;
  color: string;
  sex: string;
  size: string | null;
  age_group: string | null;
  distinguishing_marks: string | null;
  has_collar: boolean | null;
  microchipped: boolean | null;
  description: string | null;
  event_date: string;
  latitude: number;
  longitude: number;
  landmark: string | null;
  contact_phone: string | null;
  show_phone: boolean;
  current_location: string | null;
  status: string;
  status_reason: string | null;
  city_name: string | null;
  province_name: string | null;
  barangay_name: string | null;
  created_at: Date;
  resolved_at: Date | null;
  photos: string[];
};

/** Returned by the lostfound queries. */
export type MatchRow = {
  id: number;
  kind: string;
  pet_name: string | null;
  animal_type: string;
  breed: string | null;
  color: string;
  event_date: string;
  place: string | null;
  distance_m: number;
  score: number;
  photo: string | null;
  reasons: string[];
};

/** Returned by the public queries. */
export type ListingCard = {
  id: number;
  name: string;
  animal_type: string;
  breed: string | null;
  sex: string;
  age_group: string;
  headline: string;
  adoption_fee: string;
  shelter_name: string;
  shelter_slug: string;
  city_name: string | null;
  photo_id: string | null;
  published_at: Date;
};

/** Returned by the public queries. */
export type ActivityItem = {
  kind: "rescue" | "lost" | "found" | "adoption";
  title: string;
  detail: string | null;
  place: string | null;
  at: Date;
  href: string | null;
};

/** Returned by the rescuer queries. */
export type RescuerProfile = {
  organization: string | null;
  base_address: string | null;
  base_latitude: number | null;
  base_longitude: number | null;
  coverage_radius_km: number;
  availability: "available" | "busy" | "off_duty";
  skills: string[];
};

/** Returned by the rescuer queries. */
export type RescuerCase = {
  id: number;
  reference_code: string;
  animal_type: string;
  situation: string;
  urgency: string;
  status: string;
  animal_count: number;
  description: string;
  latitude: number;
  longitude: number;
  place: string | null;
  landmark: string | null;
  distance_km: number | null;
  assigned_at: Date | null;
  accepted_at: Date | null;
  started_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

/** Returned by the rescues queries. */
export type RescueDetail = {
  id: number;
  reference_code: string;
  reporter_id: string;
  reporter_name: string;
  reporter_email: string;
  animal_type: string;
  species_id: number | null;
  species_name: string | null;
  species_slug: string | null;
  situation: string;
  urgency: string;
  animal_count: number;
  description: string;
  latitude: number;
  longitude: number;
  address: string | null;
  landmark: string | null;
  region_name: string | null;
  province_name: string | null;
  city_name: string | null;
  barangay_name: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  status: RescueStatus;
  status_reason: string | null;
  assigned_rescuer_id: string | null;
  rescuer_name: string | null;
  rescuer_phone: string | null;
  rescuer_org: string | null;
  assigned_at: Date | null;
  accepted_at: Date | null;
  started_at: Date | null;
  resolved_at: Date | null;
  outcome: string | null;
  outcome_notes: string | null;
  outcome_shelter_id: string | null;
  outcome_shelter_name: string | null;
  outcome_shelter_slug: string | null;
  outcome_service_id: number | null;
  outcome_service_name: string | null;
  outcome_service_slug: string | null;
  reviewed_at: Date | null;
  reviewer_name: string | null;
  duplicate_of: number | null;
  duplicate_ref: string | null;
  created_at: Date;
  updated_at: Date;
};

/** Returned by the rescues queries. */
export type TimelineEntry = {
  id: number;
  kind: string;
  status_from: string | null;
  status_to: string | null;
  body: string | null;
  is_internal: boolean;
  created_at: Date;
  author_id: string | null;
  author_name: string | null;
  author_role: string | null;
  photos: string[];
};

/** Returned by the shelter queries. */
export type ManagedShelter = {
  id: string;
  slug: string;
  name: string;
  org_type: string;
  verification_status: "pending" | "verified" | "rejected" | "suspended";
  verification_note: string | null;
  capacity_total: number | null;
  capacity_available: number | null;
  capacity_updated_at: Date | null;
  accepts_intake: boolean;
  city_name: string | null;
  province_name: string | null;
};

/** Returned by the shelter queries. */
export type AnimalRow = {
  id: number;
  name: string;
  code: string | null;
  animal_type: string;
  breed: string | null;
  sex: string;
  age_group: string;
  status: string;
  condition: string;
  intake_date: Date;
  intake_type: string;
  photo: string | null;
  listing_id: number | null;
  listing_status: string | null;
  applications: number;
};

// --- Analytics ----------------------------------------------------------------

type KeyValue = { key: string; value: number };
type LabelValue = { label: string; value: number };

/** GET /api/admin/analytics — everything the analytics dashboard and printable report show. */
export type AnalyticsOverview = {
  period: Period;
  regions: { code: string; name: string }[];
  region: { code: string; name: string } | null;
  rescue: {
    totals: {
      received: number; pending: number; rejected: number; cancelled: number; open: number; resolved: number; unable: number;
      with_outcome: number; animals_helped: number; review_min: number | null; accept_min: number | null; resolve_hours: number | null;
    };
    trend: { label: string; received: number; resolved: number }[];
    outcomes: KeyValue[];
    animals: KeyValue[];
    situations: KeyValue[];
    urgency: { key: string; received: number; resolved: number }[];
    provinces: { code: string; name: string; received: number; resolved: number }[];
  };
  obs: {
    totals: { records: number; verified: number; flagged: number; unverified: number; sensitive: number; species: number; sources: number; undated: number };
    trend: { label: string; records: number }[];
    categories: LabelValue[];
    basis: KeyValue[];
    provinces: { code: string; name: string; records: number }[];
    threatened: LabelValue[];
    unit: Bucket;
  };
  community: {
    adoption: { completed: number; followups: number; concerns: number };
    applications: KeyValue[];
    lostFound: { lost: number; found: number; reunited: number; active: number; median_days: number | null };
    intake: { intakes: number; in_care: number; capacity: number };
  };
};

/** One group of quick-search results (GET /api/search). */
export type SearchGroup = { label: string; items: { title: string; subtitle?: string; href: string }[] };

/** Addresses of every public record (GET /api/public/sitemap). */
export type SitemapFeed = {
  species: { slug: string; updated: Date }[];
  listings: { id: number; updated: Date }[];
  posts: { id: number; updated: Date }[];
  shelters: { slug: string; updated: Date }[];
  services: { slug: string; updated: Date }[];
};
