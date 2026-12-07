"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Check, Clock, Eye, EyeOff, LogOut, MapPin, Phone, ShieldCheck, User } from "lucide-react";
import {
  Booking,
  UserProfile,
  cancelBooking,
  clearSession,
  fetchBookings,
  fetchProfile,
  getStoredUser,
  loginUser,
  registerUser,
  updateProfile,
} from "@/lib/api";

export default function ProfilePage() {
  const router = useRouter();
  const [showPass, setShowPass] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [mode, setMode] = useState<"login" | "register">("login");

  // Auth form fields (10-digit Mobile Number = primary unique ID)
  const [authFullName, setAuthFullName] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [password, setPassword] = useState("");
  const [regCity, setRegCity] = useState<"Pune" | "Mumbai">("Pune");

  // Profile edit fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState<"Pune" | "Mumbai">("Pune");
  const [area, setArea] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const hydrateUser = (u: UserProfile) => {
    setUser(u);
    setFullName(u.full_name || "");
    setPhone(u.phone || "");
    setCity(u.city === "Mumbai" ? "Mumbai" : "Pune");
    setArea(u.area || "");
  };

  useEffect(() => {
    const cached = getStoredUser();
    if (cached) {
      hydrateUser(cached);
      fetchProfile()
        .then((d) => hydrateUser(d.user))
        .catch(() => {
          clearSession();
          setUser(null);
        });
      fetchBookings()
        .then((d) => setBookings(d.bookings || []))
        .catch(() => {});
    }
  }, []);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (authPhone.length !== 10) {
      setError("Mobile number must be exactly 10 digits (numbers only).");
      return;
    }
    if (mode === "register" && authFullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    setLoading(true);
    try {
      const res =
        mode === "login"
          ? await loginUser({ phone: authPhone, password })
          : await registerUser({
              full_name: authFullName.trim(),
              phone: authPhone,
              password,
              city: regCity,
            });
      hydrateUser(res.user);
      setAuthFullName("");
      setAuthPhone("");
      setPassword("");
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    if (phone.length !== 10) {
      setError("Please enter a valid 10-digit mobile number (numbers only).");
      return;
    }
    setLoading(true);
    try {
      const res = await updateProfile({ full_name: fullName, phone, city, area });
      hydrateUser(res.user);
      setSavedMsg("Profile saved! Redirecting to home...");
      setTimeout(() => router.push("/"), 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    clearSession();
    setUser(null);
    setBookings([]);
    setSavedMsg(null);
    setError(null);
  }

  if (!user) {
    return (
      <main className="min-h-[calc(100vh-64px)] bg-slate-50 py-10 px-4">
        <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 shadow-xs space-y-5">
          <div className="text-center space-y-1">
            <div className="w-11 h-11 rounded-2xl bg-tealbrand-soft text-tealbrand-ink flex items-center justify-center mx-auto mb-2">
              <User className="w-5 h-5" />
            </div>
            <h1 className="font-head text-xl font-bold text-navy">
              {mode === "login" ? "Sign in to Kriplo" : "Create your Kriplo account"}
            </h1>
            <p className="text-xs text-slate-500">
              Your 10-digit mobile number is your unique ID—keeps bookings private and auto-fills checkout.
            </p>
          </div>

          <div className="grid grid-cols-2 bg-slate-100 rounded-xl p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(null); }}
              className={`py-2 rounded-lg transition ${mode === "login" ? "bg-white text-navy shadow-xs" : "text-slate-500"}`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setError(null); }}
              className={`py-2 rounded-lg transition ${mode === "register" ? "bg-white text-navy shadow-xs" : "text-slate-500"}`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {mode === "register" && (
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Full Name</label>
                <input
                  required
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy focus:outline-none focus:border-tealbrand"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-[11px]">
                <label className="font-semibold text-slate-500">10-Digit Mobile Number (Login ID)</label>
                <span className={authPhone.length === 10 ? "text-emerald-600 font-semibold" : "text-slate-400"}>
                  {authPhone.length}/10
                </span>
              </div>
              <input
                required
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={authPhone}
                onChange={(e) => setAuthPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210 (numbers only)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy focus:outline-none focus:border-tealbrand"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-500">Password</label>
              <div className="relative mt-1">
                <input
                  required
                  type={showPass ? "text" : "password"}
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 4 characters"
                  className="w-full rounded-xl border border-slate-200 px-3 pr-10 py-2 text-sm text-navy focus:outline-none focus:border-tealbrand"
                />
                <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy">
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === "register" && (
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Default City</label>
                <select
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value as "Pune" | "Mumbai")}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy bg-white"
                >
                  <option value="Pune">Pune</option>
                  <option value="Mumbai">Mumbai</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-navy hover:bg-navy-hover text-white py-2.5 rounded-xl text-xs font-semibold transition"
            >
              {loading ? "Please wait..." : mode === "login" ? "Login" : "Create Account"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-64px)] bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-head text-lg font-bold text-navy">My Profile</h1>
              <p className="text-xs text-slate-500">+91 {user.phone} · Auto-fills on checkout</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-red-600 hover:border-red-200 inline-flex items-center gap-1 transition"
            >
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
          {savedMsg && (
            <div className="rounded-xl bg-tealbrand-soft border border-teal-200 px-3 py-2 text-xs text-tealbrand-ink flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" /> {savedMsg}
            </div>
          )}

          <div>
            <label className="text-[11px] font-semibold text-slate-500">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px]">
              <label className="font-semibold text-slate-500 inline-flex items-center gap-1">
                <Phone className="w-3 h-3 text-tealbrand" /> 10-Digit Mobile Number (Login ID)
              </label>
              <span className={phone.length === 10 ? "text-emerald-600 font-semibold" : "text-amber-600 font-semibold"}>
                {phone.length}/10 digits
              </span>
            </div>
            <input
              required
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="9876543210"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-tealbrand" /> City
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value as "Pune" | "Mumbai")}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy bg-white"
              >
                <option value="Pune">Pune</option>
                <option value="Mumbai">Mumbai</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Area / Locality</label>
              <input
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Kothrud"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-navy hover:bg-navy-hover text-white py-2.5 rounded-xl text-xs font-semibold transition"
          >
            {loading ? "Saving..." : "Save Profile"}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xs">
          <div>
            <h2 className="font-head text-lg font-bold text-navy">My Private Bookings ({bookings.length})</h2>
            <p className="text-xs text-slate-500 inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-tealbrand" /> Visible only to +91 {user.phone}
            </p>
          </div>

          {bookings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              You haven&apos;t booked any services yet. Head back to Kriplo to book a verified specialist.
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((b) => (
                <div key={b.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-navy text-sm">{b.provider_name}</div>
                    <div className="text-slate-600">{b.booking_model} · {b.estimated_price}</div>
                    {b.scheduled_date && (
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium text-tealbrand-ink bg-tealbrand-soft px-2.5 py-0.5 rounded-full">
                        <Calendar className="w-3 h-3" /> {b.scheduled_date}
                        {b.scheduled_slot && (
                          <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {b.scheduled_slot}</span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {b.status === "pending" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm("Cancel this pending booking?")) return;
                          await cancelBooking(b.id);
                          const d = await fetchBookings();
                          setBookings(d.bookings || []);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold text-[11px]"
                      >
                        Cancel
                      </button>
                    )}
                    <span className="px-3 py-1 rounded-full bg-tealbrand-pill text-tealbrand-ink font-semibold uppercase text-[11px]">
                      {b.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
