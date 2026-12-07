"use client";

import { useEffect, useState } from "react";
import {
  Booking, MAX_UPLOAD_BYTES, Provider, fetchBookings, fetchProviders,
  registerProvider, toggleProviderOnline, updateBookingStatus, uploadProviderDoc
} from "@/lib/api";

export default function ProviderDashboardPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [myProvider, setMyProvider] = useState<Provider | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [serviceType, setServiceType] = useState("carpenter");
  const [role, setRole] = useState("");
  const [city, setCity] = useState("Pune");
  const [area, setArea] = useState("Kothrud");
  const [tier, setTier] = useState(2);
  const [priceMin, setPriceMin] = useState(400);
  const [priceMax, setPriceMax] = useState(750);
  const [docFile, setDocFile] = useState<File | null>(null);

  const load = () => {
    fetchBookings({ scope: "all" }).then((d) => setBookings(d.bookings)).catch(() => {});
    fetchProviders({ include_pending: true }).then((d) => { if (d.providers[0]) setMyProvider(d.providers[0]); }).catch(() => {});
  };

  useEffect(() => { load(); }, []);

  async function handleStatus(id: number, status: "accepted" | "declined" | "completed") {
    await updateBookingStatus(id, status);
    setMsg(`Booking #${id} marked ${status}.`);
    load();
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    setErr(null);
    const f = e.target.files?.[0] || null;
    if (!f) {
      setDocFile(null);
      return;
    }
    if (f.size > MAX_UPLOAD_BYTES) {
      setErr(`"${f.name}" is ${(f.size / (1024 * 1024)).toFixed(1)} MB. Max allowed size is 10 MB per document.`);
      e.target.value = "";
      setDocFile(null);
      return;
    }
    setDocFile(f);
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!name.trim() || !role.trim()) return;
    try {
      const res = await registerProvider({
        name, service_type: serviceType, category: "repair", role, city, area, tier,
        price_min: priceMin, price_max: priceMax, price_unit: "job",
      });
      if (docFile && res.provider?.id) {
        await uploadProviderDoc(res.provider.id, docFile, docFile.name);
      }
      setMsg(`Registered "${name}" in ${city}! Inspect documents in Admin.`);
      setName(""); setRole(""); setDocFile(null); load();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Registration failed");
    }
  }

  return (
    <main className="bg-slate-50 min-h-[calc(100vh-64px)] py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
        {msg && <div className="rounded-xl bg-tealbrand-soft border border-teal-200 px-4 py-3 text-xs font-medium text-tealbrand-ink flex justify-between"><span>{msg}</span><button onClick={() => setMsg(null)}>✕</button></div>}
        {err && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700 flex justify-between"><span>{err}</span><button onClick={() => setErr(null)}>✕</button></div>}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex justify-between items-center">
          <div>
            <h1 className="font-head text-lg font-bold text-navy">Provider Portal</h1>
            <p className="text-xs text-slate-500">Pune &amp; Mumbai bookings and onboarding</p>
          </div>
          {myProvider && (
            <button onClick={async () => { await toggleProviderOnline(myProvider.id, !myProvider.online); load(); }} className={`px-4 py-2 rounded-full text-xs font-semibold text-white ${myProvider.online ? "bg-tealbrand" : "bg-slate-500"}`}>
              {myProvider.online ? "● Online" : "Offline"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-head text-base font-bold text-navy">Incoming Bookings ({bookings.length})</h2>
            {bookings.map((b) => (
              <div key={b.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <div className="font-semibold text-navy">{b.provider_name} · {b.customer_name} ({b.customer_phone})</div>
                  <div className="text-slate-500">
                    {b.service_note} · {b.estimated_price}
                    {b.scheduled_date && ` · ${b.scheduled_date} (${b.scheduled_slot})`}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {b.status === "pending" && (<>
                    <button onClick={() => handleStatus(b.id, "accepted")} className="px-3 py-1.5 rounded-lg bg-navy text-white font-semibold">Accept</button>
                    <button onClick={() => handleStatus(b.id, "declined")} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold">Decline</button>
                  </>)}
                  {b.status === "accepted" && <button onClick={() => handleStatus(b.id, "completed")} className="px-3 py-1.5 rounded-lg bg-tealbrand text-white font-semibold">Complete</button>}
                  {(b.status === "completed" || b.status === "declined") && <span className="px-2.5 py-1 rounded-full bg-tealbrand-pill text-tealbrand-ink font-semibold uppercase">{b.status}</span>}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleRegister} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
            <h2 className="font-head text-sm font-bold text-navy">Register New Provider</h2>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Provider / Business Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input required value={role} onChange={(e) => setRole(e.target.value)} placeholder="Specialty" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs">
                <option value="Pune">Pune</option><option value="Mumbai">Mumbai</option>
              </select>
              <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area (e.g. Baner)" className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs">
                <option value="plumber">Plumber</option><option value="electrician">Electrician</option><option value="ac_repair">AC Repair</option>
                <option value="vehicle_mechanic">Bike &amp; Car Mechanic</option>
                <option value="carpenter">Carpenter</option><option value="home_nurse">Home Nurse</option><option value="deep_cleaning">Deep Cleaning</option>
              </select>
              <select value={tier} onChange={(e) => setTier(Number(e.target.value))} className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs">
                <option value={1}>Tier 1</option><option value={2}>Tier 2</option><option value={3}>Tier 3</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" value={priceMin} onChange={(e) => setPriceMin(Number(e.target.value))} className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs" />
              <input type="number" value={priceMax} onChange={(e) => setPriceMax(Number(e.target.value))} className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-slate-500">Verification Document (JPG, PNG, WEBP, PDF · Max 10 MB)</label>
              <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={handleFilePick} className="w-full text-[11px]" />
            </div>
            <button type="submit" className="w-full bg-navy text-white py-2 rounded-xl text-xs font-semibold">Submit for Verification</button>
          </form>
        </div>
      </div>
    </main>
  );
}
