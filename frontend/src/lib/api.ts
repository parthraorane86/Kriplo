export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined"
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : "http://127.0.0.1:8000");

export interface ProviderDoc {
  title: string;
  doc_type: string;
  id_no: string;
  file_url?: string;
}

export interface Provider {
  id: number;
  name: string;
  service_type: string;
  category: string;
  role: string;
  city: string;
  area: string;
  rating: number;
  completion_rate: number;
  jobs_completed: number;
  distance_km: number;
  experience_years: number;
  tier: number;
  tier_label: string;
  price_min: number;
  price_max: number;
  price_unit: string;
  verified_status: string;
  online: number;
  ai_summary: string;
  documents: ProviderDoc[];
  composite_score?: number;
  price_verdict?: string;
  price_level?: "best" | "fair" | "high";
}

export interface AIAnalysis {
  is_service_query: boolean;
  branch: string;
  service_type: string;
  severity: string;
  safety_alert: boolean;
  required_tier: number;
  title: string;
  summary: string;
  steps: string[];
  youtube_url?: string;
  fair_price_min: number;
  fair_price_max: number;
  price_unit: string;
  source?: string;
}

export interface QuoteResult {
  service_label: string;
  quoted_price: number;
  fair_min: number;
  fair_max: number;
  unit: string;
  verdict: string;
  level: "fair" | "caution" | "overcharged";
  message: string;
}

export interface Booking {
  id: number;
  customer_name: string;
  customer_phone: string;
  provider_id: number;
  provider_name: string;
  service_note: string;
  booking_model: string;
  estimated_price: string;
  status: string;
}

export interface Review {
  id: number;
  provider_id: number;
  provider_name: string;
  customer_name: string;
  rating: number;
  comment: string;
  punctuality_sentiment: string;
  quality_sentiment: string;
  spam_score: number;
  status: string;
}

export async function checkHealth() {
  const res = await fetch(`${API_URL}/api/health`, { cache: "no-store" });
  if (!res.ok) throw new Error("Backend offline");
  return res.json() as Promise<{ status: string; gemini_ready: boolean }>;
}

export async function askKriploAI(query: string, city: string) {
  const res = await fetch(`${API_URL}/api/ai/assist`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, city }),
  });
  if (!res.ok) throw new Error("AI request failed");
  return res.json() as Promise<{ analysis: AIAnalysis; matched_providers: Provider[] }>;
}

export async function checkQuote(service_key: string, quoted_price: number) {
  const res = await fetch(`${API_URL}/api/ai/check-quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ service_key, quoted_price }),
  });
  if (!res.ok) throw new Error("Quote check failed");
  return res.json() as Promise<QuoteResult>;
}

export async function fetchProviders(opts?: {
  service_type?: string;
  city?: string;
  min_tier?: number;
  include_pending?: boolean;
  sort_by?: string;
  search?: string;
}) {
  const params = new URLSearchParams({
    service_type: opts?.service_type || "all",
    city: opts?.city || "all",
    min_tier: String(opts?.min_tier || 0),
    include_pending: String(Boolean(opts?.include_pending)),
    sort_by: opts?.sort_by || "score",
    search: opts?.search || "",
  });
  const res = await fetch(`${API_URL}/api/providers?${params.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load providers");
  return res.json() as Promise<{ providers: Provider[] }>;
}

export async function registerProvider(payload: {
  name: string; service_type: string; category: string; role: string;
  city: string; area: string; tier: number; price_min: number; price_max: number; price_unit: string;
}) {
  const res = await fetch(`${API_URL}/api/providers`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Registration failed");
  return res.json() as Promise<{ provider: Provider }>;
}

export async function uploadProviderDoc(providerId: number, file: File, docTitle: string) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_URL}/api/providers/${providerId}/upload-doc?doc_title=${encodeURIComponent(docTitle)}`, { method: "POST", body: form });
  if (!res.ok) throw new Error("Upload failed");
  return res.json();
}

export async function toggleProviderOnline(id: number, online: boolean) {
  const res = await fetch(`${API_URL}/api/providers/${id}/online`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ online }),
  });
  if (!res.ok) throw new Error("Failed");
  return res.json();
}

export async function createBooking(payload: {
  customer_name: string; customer_phone: string; provider_id: number; service_note: string; booking_model: string;
}) {
  const res = await fetch(`${API_URL}/api/bookings`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Booking failed");
  return res.json() as Promise<{ booking: Booking }>;
}

export async function fetchBookings() {
  const res = await fetch(`${API_URL}/api/bookings`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<{ bookings: Booking[] }>;
}

export async function updateBookingStatus(id: number, status: "accepted" | "declined" | "completed") {
  const res = await fetch(`${API_URL}/api/bookings/${id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error("Failed");
  return res.json();
}

export async function fetchReviews(status?: string) {
  const url = status ? `${API_URL}/api/reviews?status=${status}` : `${API_URL}/api/reviews`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<{ reviews: Review[] }>;
}

export async function submitReview(payload: { provider_id: number; customer_name: string; rating: number; comment: string }) {
  const res = await fetch(`${API_URL}/api/reviews`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<{ review: Review }>;
}

export async function verifyProvider(id: number, verified_status: "approved" | "rejected") {
  const res = await fetch(`${API_URL}/api/admin/providers/${id}/verify`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verified_status }),
  });
  if (!res.ok) throw new Error("Failed");
  return res.json();
}

export async function moderateReview(id: number, status: "published" | "removed") {
  const res = await fetch(`${API_URL}/api/admin/reviews/${id}/moderate`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error("Failed");
  return res.json();
}

export async function fetchAdminStats() {
  const res = await fetch(`${API_URL}/api/admin/stats`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<{
    total_providers: number; pending_verifications: number; total_bookings: number; flagged_reviews: number; ai_queries: number;
  }>;
}
