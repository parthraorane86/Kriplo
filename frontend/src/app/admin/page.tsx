"use client";

import { useEffect, useState } from "react";
import { FileText, ExternalLink, X } from "lucide-react";
import { API_URL, Provider, Review, fetchAdminStats, fetchProviders, fetchReviews, moderateReview, verifyProvider } from "@/lib/api";

export default function AdminDashboardPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [flagged, setFlagged] = useState<Review[]>([]);
  const [filterStatus, setFilterStatus] = useState<"pending" | "approved" | "all">("pending");
  const [cityFilter, setCityFilter] = useState("all");
  const [docModalProv, setDocModalProv] = useState<Provider | null>(null);
  const [activeDocIdx, setActiveDocIdx] = useState(0);
  const [stats, setStats] = useState({ total_providers: 0, pending_verifications: 0, total_bookings: 0, flagged_reviews: 0, ai_queries: 0 });

  const load = () => {
    fetchProviders({ include_pending: true, city: cityFilter }).then((d) => setProviders(d.providers)).catch(() => {});
    fetchReviews("flagged").then((d) => setFlagged(d.reviews)).catch(() => {});
    fetchAdminStats().then(setStats).catch(() => {});
  };

  useEffect(() => { load(); }, [cityFilter]);

  const visible = providers.filter((p) => (filterStatus === "all" ? true : p.verified_status === filterStatus));
  const activeDoc = docModalProv?.documents?.[activeDocIdx];
  const docUrl = docModalProv ? `${API_URL}/api/documents/${docModalProv.id}/${activeDocIdx}` : "";
  const isPdf = activeDoc?.file_url?.toLowerCase().endsWith(".pdf");

  return (
    <main className="bg-slate-50 min-h-[calc(100vh-64px)] py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-xs text-slate-500">Approved Pros</div><div className="font-head text-2xl font-bold text-navy">{stats.total_providers}</div></div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-xs text-slate-500">Pending Docs</div><div className="font-head text-2xl font-bold text-amber-600">{stats.pending_verifications}</div></div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-xs text-slate-500">Bookings</div><div className="font-head text-2xl font-bold text-navy">{stats.total_bookings}</div></div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-xs text-slate-500">Spam Flags</div><div className="font-head text-2xl font-bold text-red-600">{stats.flagged_reviews}</div></div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-xs text-slate-500">AI Queries</div><div className="font-head text-2xl font-bold text-tealbrand-ink">{stats.ai_queries}</div></div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h2 className="font-head text-base font-bold text-navy">Document Verification ({visible.length})</h2>
              <div className="flex gap-1.5 text-xs">
                <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1 bg-slate-50">
                  <option value="all">Pune + Mumbai</option><option value="Pune">Pune</option><option value="Mumbai">Mumbai</option>
                </select>
                {(["pending", "approved", "all"] as const).map((s) => (
                  <button key={s} onClick={() => setFilterStatus(s)} className={`px-2.5 py-1 rounded-lg font-semibold capitalize ${filterStatus === s ? "bg-navy text-white" : "bg-slate-100 text-slate-600"}`}>{s}</button>
                ))}
              </div>
            </div>
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {visible.slice(0, 40).map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-navy">{p.name} <span className="text-tealbrand-ink">({p.tier_label})</span></div>
                    <div className="text-slate-500">{p.role} · {p.area}, {p.city}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => { setDocModalProv(p); setActiveDocIdx(0); }} className="px-2.5 py-1 rounded-lg bg-tealbrand-soft border border-teal-200 text-tealbrand-ink font-semibold inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" /> View Docs ({p.documents?.length || 0})
                    </button>
                    {p.verified_status !== "approved" && <button onClick={async () => { await verifyProvider(p.id, "approved"); load(); }} className="px-2.5 py-1 rounded-lg bg-navy text-white font-semibold">Approve</button>}
                    {p.verified_status !== "rejected" && <button onClick={async () => { await verifyProvider(p.id, "rejected"); load(); }} className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold">Reject</button>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
            <h2 className="font-head text-base font-bold text-navy">Spam Review Moderation ({flagged.length})</h2>
            {flagged.map((r) => (
              <div key={r.id} className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 space-y-2 text-xs">
                <div className="flex justify-between"><span className="font-semibold text-navy">{r.provider_name}</span><span className="font-mono font-bold text-red-700">{Math.round(r.spam_score * 100)}%</span></div>
                <p className="text-slate-700">&ldquo;{r.comment}&rdquo;</p>
                <div className="flex gap-2">
                  <button onClick={async () => { await moderateReview(r.id, "removed"); load(); }} className="px-3 py-1 rounded-lg bg-red-600 text-white font-semibold">Remove</button>
                  <button onClick={async () => { await moderateReview(r.id, "published"); load(); }} className="px-3 py-1 rounded-lg border border-slate-200 bg-white font-semibold">Keep</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {docModalProv && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div><h3 className="font-head text-lg font-bold text-navy">{docModalProv.name}</h3><p className="text-xs text-slate-500">{docModalProv.tier_label} · {docModalProv.city}</p></div>
              <button onClick={() => setDocModalProv(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              {docModalProv.documents.map((d, i) => (
                <button key={i} onClick={() => setActiveDocIdx(i)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${activeDocIdx === i ? "bg-navy text-white border-navy" : "bg-slate-50 border-slate-200"}`}>{i + 1}. {d.doc_type}</button>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center">
              {isPdf ? <iframe src={docUrl} className="w-full h-[340px] rounded-lg bg-white" /> : <img src={docUrl} alt="Doc" className="max-h-[340px] rounded-lg border border-slate-200" />}
              <a href={docUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-tealbrand-ink hover:underline">Open Full Document <ExternalLink className="w-3.5 h-3.5" /></a>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={async () => { await verifyProvider(docModalProv.id, "rejected"); setDocModalProv(null); load(); }} className="px-4 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-semibold">Reject</button>
              <button onClick={async () => { await verifyProvider(docModalProv.id, "approved"); setDocModalProv(null); load(); }} className="px-5 py-2 rounded-xl bg-navy text-white text-xs font-semibold">Approve Tier {docModalProv.tier}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
