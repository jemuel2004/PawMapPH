/**
 * Domain vocabularies shared by the database layer and the UI.
 * The values mirror CHECK constraints in db/migrations/0001_core.sql.
 */

export type Option<T extends string = string> = { value: T; label: string };

function options<T extends string>(map: Record<T, string>): Option<T>[] {
  return (Object.keys(map) as T[]).map((value) => ({ value, label: map[value] }));
}

export const ROLE_LABELS = {
  admin: "Administrator",
  staff: "Staff",
  client: "Client",
  rescuer: "Rescuer",
  shelter_manager: "Shelter manager",
} as const;
export type Role = keyof typeof ROLE_LABELS;
export const ROLES = Object.keys(ROLE_LABELS) as Role[];

export const USER_STATUS_LABELS = {
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
} as const;
export type UserStatus = keyof typeof USER_STATUS_LABELS;

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin",
  staff: "/admin",
  client: "/account",
  rescuer: "/rescuer",
  shelter_manager: "/shelter",
};

// --- Rescue reports --------------------------------------------------------

export const RESCUE_ANIMAL_TYPES = {
  dog: "Dog",
  cat: "Cat",
  bird: "Bird",
  wildlife: "Wildlife",
  livestock: "Livestock",
  other: "Other animal",
} as const;
export type RescueAnimalType = keyof typeof RESCUE_ANIMAL_TYPES;

export const RESCUE_SITUATIONS = {
  stray: "Stray",
  injured: "Injured",
  abandoned: "Abandoned",
  endangered: "Endangered or protected species",
  trapped: "Trapped",
  abused: "Abused or neglected",
  other: "Other",
} as const;
export type RescueSituation = keyof typeof RESCUE_SITUATIONS;

export const URGENCY_LABELS = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
} as const;
export type Urgency = keyof typeof URGENCY_LABELS;

export const RESCUE_STATUS_LABELS = {
  pending: "Awaiting review",
  approved: "Approved",
  rejected: "Rejected",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In progress",
  resolved: "Resolved",
  unable_to_locate: "Unable to locate",
  cancelled: "Cancelled",
} as const;
export type RescueStatus = keyof typeof RESCUE_STATUS_LABELS;

/** Statuses where the case is still open and needs work. */
export const RESCUE_OPEN_STATUSES: RescueStatus[] = [
  "pending",
  "approved",
  "assigned",
  "accepted",
  "in_progress",
];
export const RESCUE_CLOSED_STATUSES: RescueStatus[] = [
  "resolved",
  "unable_to_locate",
  "rejected",
  "cancelled",
];

export const RESCUE_OUTCOME_LABELS = {
  rescued: "Rescued",
  treated_on_site: "Treated on site",
  referred_to_vet: "Referred to a veterinarian",
  taken_to_shelter: "Taken to a shelter",
  reunited_with_owner: "Reunited with owner",
  released_to_wild: "Released to the wild",
  turned_over_to_authorities: "Turned over to authorities (DENR/LGU)",
  deceased: "Deceased",
  other: "Other outcome",
} as const;
export type RescueOutcome = keyof typeof RESCUE_OUTCOME_LABELS;

// --- Lost and found --------------------------------------------------------

export const LF_KIND_LABELS = { lost: "Lost", found: "Found" } as const;
export type LostFoundKind = keyof typeof LF_KIND_LABELS;

export const PET_TYPES = {
  dog: "Dog",
  cat: "Cat",
  bird: "Bird",
  rabbit: "Rabbit",
  other: "Other",
} as const;
export type PetType = keyof typeof PET_TYPES;

export const SEX_LABELS = { male: "Male", female: "Female", unknown: "Unknown" } as const;
export type Sex = keyof typeof SEX_LABELS;

export const SIZE_LABELS = { small: "Small", medium: "Medium", large: "Large" } as const;
export type Size = keyof typeof SIZE_LABELS;

export const LF_AGE_LABELS = {
  young: "Young",
  adult: "Adult",
  senior: "Senior",
  unknown: "Unknown",
} as const;

export const LF_STATUS_LABELS = {
  pending: "Awaiting review",
  active: "Active",
  reunited: "Reunited",
  closed: "Closed",
  rejected: "Rejected",
} as const;
export type LostFoundStatus = keyof typeof LF_STATUS_LABELS;

export const LF_LOCATION_LABELS = {
  with_finder: "With the finder",
  at_shelter: "At a shelter",
  at_vet: "At a veterinary clinic",
  released: "Released where found",
  unknown: "Unknown",
} as const;

// --- Shelters, animals, adoption ------------------------------------------

export const ORG_TYPE_LABELS = {
  shelter: "Animal shelter",
  rescue_group: "Rescue group",
  sanctuary: "Sanctuary",
  pound: "Municipal pound",
  wildlife_center: "Wildlife rescue center",
} as const;
export type OrgType = keyof typeof ORG_TYPE_LABELS;

export const SHELTER_SERVICE_LABELS = {
  adoption: "Adoption",
  rescue: "Rescue",
  foster: "Foster program",
  spay_neuter: "Spay and neuter",
  vaccination: "Vaccination",
  rehabilitation: "Rehabilitation",
  education: "Humane education",
} as const;

export const VERIFICATION_LABELS = {
  pending: "Not yet verified",
  verified: "Verified",
  rejected: "Rejected",
  suspended: "Suspended",
} as const;
export type VerificationStatus = keyof typeof VERIFICATION_LABELS;

export const SERVICE_TYPE_LABELS = {
  vet_clinic: "Veterinary clinic",
  animal_hospital: "Animal hospital",
  government_vet: "Government veterinary office",
  spay_neuter: "Spay and neuter program",
  animal_welfare: "Animal welfare organization",
  wildlife_rescue: "Wildlife rescue center",
} as const;
export type ServiceType = keyof typeof SERVICE_TYPE_LABELS;

export const VET_OFFERING_LABELS = {
  consultation: "Consultation",
  vaccination: "Vaccination",
  surgery: "Surgery",
  spay_neuter: "Spay and neuter",
  laboratory: "Laboratory",
  grooming: "Grooming",
  boarding: "Boarding",
  exotic_animals: "Exotic animals",
  emergency: "Emergency care",
} as const;

export const SHELTER_ANIMAL_TYPES = PET_TYPES;

export const AGE_GROUP_LABELS = {
  baby: "Puppy or kitten",
  young: "Young",
  adult: "Adult",
  senior: "Senior",
} as const;
export type AgeGroup = keyof typeof AGE_GROUP_LABELS;

export const INTAKE_TYPE_LABELS = {
  stray: "Stray",
  owner_surrender: "Owner surrender",
  rescue: "Rescue",
  transfer: "Transfer from another shelter",
  born_in_care: "Born in care",
  returned: "Returned adoption",
} as const;
export type IntakeType = keyof typeof INTAKE_TYPE_LABELS;

export const CONDITION_LABELS = {
  healthy: "Healthy",
  minor_issues: "Minor issues",
  under_treatment: "Under treatment",
  critical: "Critical",
  recovering: "Recovering",
  special_needs: "Special needs",
} as const;
export type Condition = keyof typeof CONDITION_LABELS;

export const ANIMAL_STATUS_LABELS = {
  in_care: "In care",
  available: "Available for adoption",
  reserved: "Reserved",
  adopted: "Adopted",
  transferred: "Transferred",
  returned_to_owner: "Returned to owner",
  deceased: "Deceased",
} as const;
export type AnimalStatus = keyof typeof ANIMAL_STATUS_LABELS;

export const LISTING_STATUS_LABELS = {
  draft: "Draft",
  published: "Published",
  paused: "Paused",
  closed: "Closed",
} as const;
export type ListingStatus = keyof typeof LISTING_STATUS_LABELS;

export const APPLICATION_STATUS_LABELS = {
  submitted: "Submitted",
  under_review: "Under review",
  interview: "Interview scheduled",
  approved: "Approved",
  rejected: "Not approved",
  withdrawn: "Withdrawn",
  completed: "Adoption completed",
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUS_LABELS;

export const HOME_TYPE_LABELS = {
  house: "House",
  apartment: "Apartment",
  condo: "Condominium",
  townhouse: "Townhouse",
  other: "Other",
} as const;

export const HOME_OWNERSHIP_LABELS = {
  own: "Owned",
  rent: "Rented",
  living_with_family: "Living with family",
} as const;

export const FOLLOWUP_METHOD_LABELS = {
  home_visit: "Home visit",
  phone_call: "Phone call",
  message: "Message",
  photo_update: "Photo update",
} as const;

export const WELLBEING_LABELS = {
  thriving: "Thriving",
  adjusting: "Adjusting",
  concerns: "Concerns raised",
  returned: "Returned to shelter",
} as const;

// --- Records, verification, data -------------------------------------------

export const IUCN_LABELS = {
  EX: "Extinct",
  EW: "Extinct in the wild",
  CR: "Critically endangered",
  EN: "Endangered",
  VU: "Vulnerable",
  NT: "Near threatened",
  LC: "Least concern",
  DD: "Data deficient",
  NE: "Not evaluated",
} as const;
export type IucnStatus = keyof typeof IUCN_LABELS;
export const THREATENED_IUCN: IucnStatus[] = ["CR", "EN", "VU"];

export const RECORD_VERIFICATION_LABELS = {
  unverified: "Unverified",
  verified: "Verified",
  flagged: "Flagged",
  rejected: "Rejected",
} as const;
export type RecordVerification = keyof typeof RECORD_VERIFICATION_LABELS;

export const BASIS_OF_RECORD_LABELS: Record<string, string> = {
  HUMAN_OBSERVATION: "Human observation",
  MACHINE_OBSERVATION: "Machine observation",
  PRESERVED_SPECIMEN: "Preserved specimen",
  MATERIAL_SAMPLE: "Material sample",
  MATERIAL_CITATION: "Material citation",
  LIVING_SPECIMEN: "Living specimen",
  OCCURRENCE: "Occurrence",
  OBSERVATION: "Observation",
  FOSSIL_SPECIMEN: "Fossil specimen",
};

export const SOURCE_TYPE_LABELS = {
  gbif: "GBIF",
  inaturalist: "iNaturalist",
  openstreetmap: "OpenStreetMap",
  government: "Government agency",
  partner: "Partner organization",
  internal: "PawMap PH",
  other: "Other",
} as const;
export type SourceType = keyof typeof SOURCE_TYPE_LABELS;

export const IMPORT_STATUS_LABELS = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  completed_with_errors: "Completed with errors",
  failed: "Failed",
  cancelled: "Cancelled",
} as const;
export type ImportStatus = keyof typeof IMPORT_STATUS_LABELS;

export const DUPLICATE_STATUS_LABELS = {
  pending: "Needs review",
  merged: "Merged",
  dismissed: "Not a duplicate",
} as const;

export const FEEDBACK_TARGET_LABELS = {
  species: "Animal information",
  shelter: "Shelter or rescue group",
  vet_service: "Veterinary or welfare service",
  observation: "Animal record",
  general: "General",
} as const;
export type FeedbackTarget = keyof typeof FEEDBACK_TARGET_LABELS;

export const FEEDBACK_ISSUE_LABELS = {
  incorrect_information: "Incorrect information",
  outdated_listing: "Outdated listing",
  permanently_closed: "Permanently closed",
  wrong_location: "Wrong location on the map",
  duplicate: "Duplicate entry",
  inappropriate_content: "Inappropriate content",
  other: "Something else",
} as const;
export type FeedbackIssue = keyof typeof FEEDBACK_ISSUE_LABELS;

export const FEEDBACK_STATUS_LABELS = {
  open: "Open",
  in_review: "In review",
  resolved: "Resolved",
  dismissed: "Dismissed",
} as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUS_LABELS;

export const ANNOUNCEMENT_AUDIENCE_LABELS = {
  everyone: "Everyone",
  client: "Clients",
  rescuer: "Rescuers",
  shelter_manager: "Shelter managers",
  admin: "Administrators and staff",
} as const;
export type AnnouncementAudience = keyof typeof ANNOUNCEMENT_AUDIENCE_LABELS;

export const ANNOUNCEMENT_LEVEL_LABELS = {
  info: "Information",
  warning: "Warning",
  critical: "Critical",
} as const;

export const RESCUER_AVAILABILITY_LABELS = {
  available: "Available",
  busy: "On a case",
  off_duty: "Off duty",
} as const;
export type RescuerAvailability = keyof typeof RESCUER_AVAILABILITY_LABELS;

export const RESCUER_SKILLS = {
  dogs: "Dogs",
  cats: "Cats",
  "first aid": "Animal first aid",
  wildlife: "Wildlife handling",
  reptiles: "Snakes and reptiles",
  birds: "Birds",
  marine: "Marine animals",
  livestock: "Livestock",
  "rope rescue": "Rope and height rescue",
  "water rescue": "Water and flood rescue",
  transport: "Has a vehicle for transport",
} as const;

/** Approximate bounding box of the Philippines, used to validate coordinates. */
export const PH_BOUNDS = { minLat: 4.2, maxLat: 21.5, minLng: 116.0, maxLng: 127.2 } as const;
export const PH_CENTER: [number, number] = [122.4, 12.2];

export const toOptions = options;

/** Shelter animal statuses that count against a shelter's capacity. */
export const IN_CARE_STATUSES = ["in_care", "available", "reserved"] as const;
