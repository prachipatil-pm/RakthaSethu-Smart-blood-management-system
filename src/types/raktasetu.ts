export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export type BloodInventoryMap = Partial<Record<BloodGroup, number>>;

export type UserRole = 'donor' | 'patient' | 'hospital' | 'admin';

export type UrgencyLevel = 'Critical' | 'High' | 'Normal';

export type RequestStatus =
  | 'Pending'
  | 'Matching'
  | 'Donor Found'
  | 'Blood Arranged'
  | 'Completed'
  | 'Cancelled';

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export type ThemePreference = 'light' | 'dark' | 'system';

export type LanguageCode = 'en' | 'kn' | 'hi' | 'te' | 'ta' | 'ml' | 'mr';

export type PageRoute =
  | 'home'
  | 'auth'
  | 'donor-register'
  | 'find-blood'
  | 'emergency-request'
  | 'hospitals'
  | 'awareness'
  | 'dashboard';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  bloodGroup: BloodGroup | 'Unknown';
  city?: string;
  lat?: number;
  lng?: number;
  emailVerified?: boolean;
  verified: boolean;
  preferredTheme?: ThemePreference;
  preferredLanguage?: LanguageCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DonorRecord {
  uid: string;
  displayLabel: string;
  age: number;
  bloodGroup: BloodGroup;
  city: string;
  lat?: number;
  lng?: number;
  isAvailable: boolean;
  preferredContactMethod: 'in_app' | 'hospital_relay' | 'email_relay';
  eligibilityConfirmed: boolean;
  lastDonationDate?: string;
  totalDonations?: number;
  verified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HospitalRecord {
  id: string;
  ownerUid: string;
  name: string;
  bloodBankName?: string;
  address: string;
  city: string;
  phone: string;
  lat: number;
  lng: number;
  operatingHours: string;
  availableBloodGroups?: BloodGroup[];
  bloodInventory?: BloodInventoryMap;
  inventoryUpdatedAt?: unknown;
  licenseNumber?: string;
  verificationStatus: VerificationStatus;
  isSampleData?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BloodBankRecord {
  id: string;
  ownerUid: string;
  hospitalId?: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  lat: number;
  lng: number;
  operatingHours?: string;
  availableBloodGroups?: BloodGroup[];
  bloodInventory?: BloodInventoryMap;
  inventoryUpdatedAt?: unknown;
  unitsConfirmed: boolean;
  verificationStatus: VerificationStatus;
  isSampleData?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BloodRequestRecord {
  id: string;
  requestCode: string;
  requesterUid: string;
  patientInitials: string;
  requiredBloodGroup: BloodGroup;
  hospitalName: string;
  hospitalLocation: string;
  city: string;
  lat?: number;
  lng?: number;
  requiredUnits: number;
  urgency: UrgencyLevel;
  requiredDateTime: string;
  status: RequestStatus;
  matchedDonorCount?: number;
  matchedBankCount?: number;
  responderUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  senderUid: string;
  title: string;
  message: string;
  type: 'match_alert' | 'status_update' | 'verification' | 'system';
  relatedRequestId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface DonationHistoryRecord {
  id: string;
  donorUid: string;
  hospitalName: string;
  city: string;
  bloodGroup: BloodGroup;
  units: number;
  donationDate: string;
  verifiedByHospital: boolean;
  createdAt?: unknown;
}

export interface VerificationRequestRecord {
  id: string;
  applicantUid: string;
  hospitalId: string;
  organizationName: string;
  licenseNumber: string;
  documentNotes?: string;
  status: VerificationStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformStatsRecord {
  totalRequests: number;
  fulfilledRequests: number;
  activeDonors: number;
  verifiedHospitals: number;
  connectedBloodBanks: number;
  updatedAt?: unknown;
}

export interface GeoCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
  label?: string;
  locality?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  formattedAddress?: string;
  geocodeProvider?: 'google' | 'osm' | 'coordinates';
  source: 'gps' | 'manual';
  updatedAt: number;
}

export interface DiscoveredHospitalPlace {
  placeId: string;
  name: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  distanceKm: number;
  businessStatus?: string;
  openNow?: boolean | null;
  operatingHours?: string;
  googleMapsUri?: string;
  types: string[];
  category: 'hospital' | 'blood_bank';
  source?: 'verified_registry' | 'google_places';
  isVerified?: boolean;
  verifiedHospitalId?: string;
  availableBloodGroups?: BloodGroup[];
  bloodInventory?: BloodInventoryMap;
  inventoryUpdatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestedAction?: {
    label: string;
    route: PageRoute;
    prefillBloodGroup?: BloodGroup;
    prefillCity?: string;
  };
}
