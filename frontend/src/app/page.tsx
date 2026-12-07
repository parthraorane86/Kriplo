"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight, Ban, Calendar, Check, ExternalLink, IndianRupee,
  LayoutGrid, MapPin, Scale, ShieldAlert, ShieldCheck, Sparkles, X
} from "lucide-react";
import {
  AIAnalysis, Booking, Provider, QuoteResult,
  askKriploAI, checkQuote, createBooking, fetchBookings,
  fetchProviders, submitReview
} from "@/lib/api";

const TOP_SERVICES = [
  { id: "plumber", label: "Plumber", icon: "/icons/plumber.png" },
  { id: "electrician", label: "Electrician", icon: "/icons/electrician.png" },
  { id: "ac_repair", label: "AC Repair", icon: "/icons/ac_repair.png" },
  { id: "appliance_repair", label: "Appliances", icon: "/icons/appliance_repair.png" },
  { id: "ro_purifier", label: "Water Purifier", icon: "/icons/ro_purifier.png" },
  { id: "deep_cleaning", label: "Deep Cleaning", icon: "/icons/deep_cleaning.png" },
  { id: "home_nurse", label: "Home Nurse", icon: "/icons/home_nurse.png" },
  { id: "home_tutor", label: "Home Tutor", icon: "/icons/home_tutor.png" },
  { id: "carpenter", label: "Carpenter", icon: "/icons/carpenter.png" },
  { id: "painting", label: "Painting", icon: "/icons/painting.png" },
  { id: "pest_control", label: "Pest Control", icon: "/icons/pest_control.png" },
];

const MORE_SERVICES = [
  { id: "elderly_caretaker", label: "Elderly Care", icon: "/icons/elderly_caretaker.png" },
  { id: "physiotherapist", label: "Physiotherapist", icon: "/icons/physiotherapist.png" },
  { id: "babysitter", label: "Babysitter", icon: "/icons/babysitter.png" },
  { id: "home_lab", label: "Home Lab Test", icon: "/icons/home_lab.png" },
  { id: "home_cook", label: "Home Cook", icon: "/icons/home_cook.png" },
  { id: "packers_movers", label: "Packers & Movers", icon: "/icons/packers_movers.png" },
  { id: "sofa_cleaning", label: "Sofa & Tank", icon: "/icons/sofa_cleaning.png" },
  { id: "pet_care", label: "Pet Care", icon: "/icons/pet_care.png" },
  { id: "salon_home", label: "Salon at Home", icon: "/icons/salon_home.png" },
  { id: "driver", label: "Driver", icon: "/icons/driver.png" },
  { id: "car_wash", label: "Car Wash", icon: "/icons/car_wash.png" },
  { id: "tech_locksmith", label: "Laptop & CCTV", icon: "/icons/tech_locksmith.png" },
];

const ALL_SERVICES = [...TOP_SERVICES, ...MORE_SERVICES];

const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;

function getBookingModels(serviceType: string): string[] {
  switch (serviceType) {
    case "home_nurse":
    case "elderly_caretaker":
    case "babysitter":
      return ["Single Visit", "Daily Shift", "Recurring Plan"];
    case "home_tutor":
    case "physiotherapist":
      return ["Single Session", "Monthly Recurring"];
    case "pet_care":
      return ["Single Walk / Visit", "Daily Recurring", "Multi-Day Sitting"];
    case "home_cook":
      return ["Trial Meal", "Monthly Recurring"];
    case "driver":
      return ["Hourly City", "Full-Day", "Outstation Trip"];
    default:
      // Repairs, cleaning, shifting, salon, car wash, lab tests: On-Demand / Scheduled only
      return ["On-Demand", "Scheduled Slot"];
  }
}

function sortProviders(list: Provider[], sortBy: string): Provider[] {
  const c = [...list];
  if (sortBy === "price_asc") c.sort((a, b) => a.price_min - b.price_min);
  else if (sortBy === "price_desc") c.sort((a, b) => b.price_max - a.price_max);
  else if (sortBy === "rating") c.sort((a, b) => b.rating - a.rating);
  else if (sortBy === "jobs") c.sort((a, b) => b.jobs_completed - a.jobs_completed);
  else c.sort((a, b) => (b.composite_score || 0) - (a.composite_score || 0));
  return c;
}

export default function CustomerHomePage() {
  const [city, setCity] = useState<"Pune" | "Mumbai">("Pune");
  const [showCityModal, setShowCityModal] = useState(true);

  // Expanding Spotlight AI Workspace state
  const [aiOpen, setAiOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [loadingAI, setLoadingAI] = useState(false);
  const [thinkingStep, setThinkingStep] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(null);
  const [aiMatched, setAiMatched] = useState<Provider[]>([]);
  const [aiSortBy, setAiSortBy] = useState("score");

  // Service grid state
  const [showAllServices, setShowAllServices] = useState(false);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [serviceProvs, setServiceProvs] = useState<Provider[]>([]);
  const [loadingService, setLoadingService] = useState(false);
  const [serviceSortBy, setServiceSortBy] = useState("score");
  const servicePanelRef = useRef<HTMLDivElement | null>(null);

  // Secondary modals
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [showBookingsModal, setShowBookingsModal] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [quoteService, setQuoteService] = useState("plumber");
  const [quoteAmount, setQuoteAmount] = useState("1500");
  const [quoteResult, setQuoteResult] = useState<QuoteResult | null>(null);

  // Comparison & Booking/Review
  const [compareMap, setCompareMap] = useState<Record<number, Provider>>({});
  const [bookProv, setBookProv] = useState<Provider | null>(null);
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [bookingModel, setBookingModel] = useState("On-Demand");
  function openBookModal(p: Provider) {
    const models = getBookingModels(p.service_type);
    setBookingModel(models[0]);
    setBookProv(p);
  }

  const [reviewProv, setReviewProv] = useState<{ id: number; name: string } | null>(null);
  const [revName, setRevName] = useState("");
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState("");

  const [toast, setToast] = useState<string | null>(null);
  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 3500);
  };

  // Close Spotlight AI on Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && aiOpen) setAiOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aiOpen]);

  // Smooth multi-stage thinking progress bar while loadingAI
  useEffect(() => {
    if (!loadingAI) return;
    setThinkingStep(0);
    setProgressPct(18);
    const t1 = setTimeout(() => { setThinkingStep(1); setProgressPct(54); }, 650);
    const t2 = setTimeout(() => { setThinkingStep(2); setProgressPct(84); }, 1450);
    const t3 = setTimeout(() => { setProgressPct(94); }, 2300);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [loadingAI]);

  const THINKING_STEPS = [
    "Checking query with local TF-IDF gatekeeper...",
    "Diagnosing problem & safety rules with Kriplo AI...",
    `Comparing ${city} fair prices & ranking verified pros...`,
  ];

  // Fetch service providers when tile clicked & scroll smoothly into view
  useEffect(() => {
    if (!selectedService) return;
    setLoadingService(true);
    fetchProviders({ service_type: selectedService, city, sort_by: serviceSortBy })
      .then((d) => {
        setServiceProvs(d.providers);
        setTimeout(() => {
          servicePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 120);
      })
      .catch(() => notify("Cannot reach backend API."))
      .finally(() => setLoadingService(false));
  }, [selectedService, city, serviceSortBy]);

  function handleCityChange(newCity: "Pune" | "Mumbai") {
    setCity(newCity);
    setShowCityModal(false);
    setCompareMap({});
    if (aiOpen && submittedQuery) {
      runAI(submittedQuery, newCity);
    }
  }

  const sortedAiMatched = useMemo(() => sortProviders(aiMatched, aiSortBy), [aiMatched, aiSortBy]);
  const comparedList = Object.values(compareMap);
  const selectedServiceMeta = ALL_SERVICES.find((s) => s.id === selectedService);

  function toggleCompare(p: Provider) {
    setCompareMap((prev) => {
      const next = { ...prev };
      if (next[p.id]) delete next[p.id];
      else {
        const keys = Object.keys(next);
        if (keys.length >= 3) delete next[Number(keys[0])];
        next[p.id] = p;
      }
      return next;
    });
  }

  async function runAI(qText: string, targetCity = city) {
    if (!qText.trim()) return;
    setAiOpen(true);
    setSubmittedQuery(qText);
    setAnalysis(null);
    setAiMatched([]);
    setLoadingAI(true);
    try {
      const data = await askKriploAI(qText, targetCity);
      setProgressPct(100);
      // Tiny deliberate pause so 100% progress bar glides smoothly before revealing results
      await new Promise((r) => setTimeout(r, 260));
      setAnalysis(data.analysis);
      setAiMatched(data.matched_providers || []);
      setAiSortBy("score");
    } catch {
      notify("AI request failed. Check backend.");
    } finally {
      setLoadingAI(false);
    }
  }

  async function openBookings() {
    setShowBookingsModal(true);
    fetchBookings().then((d) => setBookings(d.bookings)).catch(() => {});
  }

  async function handleQuoteCheck(e: React.FormEvent) {
    e.preventDefault();
    const num = parseInt(quoteAmount, 10);
    if (!num) return;
    setQuoteResult(await checkQuote(quoteService, num));
  }

  async function handleBookSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bookProv || !custName.trim() || !custPhone.trim()) return;
    await createBooking({
      customer_name: custName, customer_phone: custPhone,
      provider_id: bookProv.id, service_note: submittedQuery || query || bookProv.role, booking_model: bookingModel,
    });
    notify(`Booked ${bookProv.name} in ${city}!`);
    setBookProv(null);
    setCustName("");
    setCustPhone("");
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewProv || !revName.trim() || !revComment.trim()) return;
    const res = await submitReview({ provider_id: reviewProv.id, customer_name: revName, rating: revRating, comment: revComment });
    notify(res.review.status === "flagged" ? "Review flagged for Admin spam check!" : "Review published!");
    setReviewProv(null);
    setRevName("");
    setRevComment("");
  }

  const renderCompareTable = () => {
    if (comparedList.length === 0) return null;
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.35, ease: SMOOTH_EASE }}
        className="rounded-2xl border-2 border-tealbrand/40 bg-tealbrand-soft/70 p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="font-head font-bold text-sm text-navy flex items-center gap-2">
            <Scale className="w-4 h-4 text-tealbrand-ink" /> Comparing {comparedList.length} Pros in {city}
          </div>
          <button onClick={() => setCompareMap({})} className="text-xs font-semibold text-tealbrand-ink hover:underline">Clear</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left bg-white rounded-xl overflow-hidden border border-slate-200">
            <thead className="bg-navy text-white">
              <tr>
                <th className="p-2.5">Provider</th><th className="p-2.5">Price</th><th className="p-2.5">Rating</th><th className="p-2.5">Jobs</th><th className="p-2.5">Area</th><th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {comparedList.map((p) => (
                <tr key={p.id} className="border-t border-slate-100">
                  <td className="p-2.5 font-semibold text-navy">{p.name}</td>
                  <td className="p-2.5 font-bold text-tealbrand-ink">₹{p.price_min}–₹{p.price_max}/{p.price_unit}</td>
                  <td className="p-2.5">★ {p.rating}</td>
                  <td className="p-2.5">{p.jobs_completed}</td>
                  <td className="p-2.5">{p.area}</td>
                  <td className="p-2.5"><button onClick={() => openBookModal(p)} className="px-3 py-1 rounded-lg bg-navy text-white font-semibold">Book</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>
    );
  };

  const renderProCard = (p: Provider, showVerdict = false, idx = 0) => {
    const isCompared = Boolean(compareMap[p.id]);
    const verdictCls =
      p.price_level === "best" ? "bg-emerald-100 text-emerald-800"
      : p.price_level === "high" ? "bg-amber-100 text-amber-800"
      : "bg-tealbrand-pill text-tealbrand-ink";

    return (
      <motion.div
        key={p.id}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: Math.min(idx * 0.06, 0.35), ease: SMOOTH_EASE }}
        className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
          isCompared ? "border-tealbrand ring-1 ring-tealbrand" : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="font-semibold text-sm text-navy">{p.name}</h4>
                {showVerdict && p.price_verdict && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${verdictCls}`}>{p.price_verdict}</span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{p.role}</p>
              <p className="text-[11px] text-slate-400">{p.area}, {p.city} · {p.distance_km} km · {p.tier_label}</p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-bold text-navy">★ {p.rating}</div>
              <div className="text-[11px] font-medium text-tealbrand-ink">{p.jobs_completed} jobs</div>
            </div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <div>
            <div className="font-head font-bold text-sm text-navy">₹{p.price_min} – ₹{p.price_max}</div>
            <div className="text-[10px] text-slate-400">per {p.price_unit}</div>
          </div>
          <div className="flex gap-1.5">
            <button onClick={() => toggleCompare(p)} className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition ${isCompared ? "bg-tealbrand text-white border-tealbrand" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              {isCompared ? "✓" : "Compare"}
            </button>
            <button onClick={() => setReviewProv({ id: p.id, name: p.name })} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50">
              Review
            </button>
            <button onClick={() => openBookModal(p)} className="bg-navy hover:bg-navy-hover text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition">
              Book
            </button>
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <main className="min-h-screen bg-white">
      {/* CLEAN UTILITY SUB-BAR */}
      <div className="border-b border-slate-100 bg-slate-50/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Serving:</span>
            <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
              {(["Pune", "Mumbai"] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => handleCityChange(c)}
                  className={`px-3 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition ${
                    city === c ? "bg-navy text-white" : "text-slate-600 hover:text-navy"
                  }`}
                >
                  <MapPin className="w-3 h-3" /> {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button onClick={() => setShowQuoteModal(true)} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-navy font-medium hover:border-tealbrand inline-flex items-center gap-1.5 transition">
              <IndianRupee className="w-3.5 h-3.5 text-tealbrand" /> Quote Checker
            </button>
            <button onClick={openBookings} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-navy font-medium hover:border-tealbrand inline-flex items-center gap-1.5 transition">
              <Calendar className="w-3.5 h-3.5 text-tealbrand" /> My Bookings
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CLEAN SPLIT ABOVE THE FOLD */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* LEFT (7 COLS): MINIMAL 3D SERVICE ICON GRID */}
          <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="font-head text-lg sm:text-xl font-bold text-navy">
                What do you need in <span className="text-tealbrand">{city}</span>?
              </h1>
              <span className="text-xs text-slate-400">23 verified services</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {TOP_SERVICES.map((svc) => {
                const active = selectedService === svc.id;
                return (
                  <button
                    key={svc.id}
                    onClick={() => setSelectedService(active ? null : svc.id)}
                    className={`group flex flex-col items-center text-center p-2.5 rounded-2xl border transition duration-300 ${
                      active
                        ? "border-tealbrand bg-tealbrand-soft ring-1 ring-tealbrand"
                        : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center p-2 mb-2 overflow-hidden">
                      <img src={svc.icon} alt={svc.label} className="w-full h-full object-contain group-hover:scale-105 transition duration-300" />
                    </div>
                    <span className={`text-xs font-medium leading-tight ${active ? "text-tealbrand-ink font-semibold" : "text-slate-700"}`}>
                      {svc.label}
                    </span>
                  </button>
                );
              })}

              <button
                onClick={() => setShowAllServices(!showAllServices)}
                className={`group flex flex-col items-center text-center p-2.5 rounded-2xl border transition duration-300 ${
                  showAllServices ? "border-navy bg-slate-100" : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-100 border border-slate-200/70 flex items-center justify-center mb-2">
                  <LayoutGrid className="w-7 h-7 text-navy" />
                </div>
                <span className="text-xs font-semibold text-navy leading-tight">
                  {showAllServices ? "Show Less" : "All Services"}
                </span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {showAllServices && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.45, ease: SMOOTH_EASE }}
                  className="overflow-hidden"
                >
                  <div className="pt-4 border-t border-slate-100 grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {MORE_SERVICES.map((svc) => {
                      const active = selectedService === svc.id;
                      return (
                        <button
                          key={svc.id}
                          onClick={() => setSelectedService(active ? null : svc.id)}
                          className={`group flex flex-col items-center text-center p-2.5 rounded-2xl border transition duration-300 ${
                            active
                              ? "border-tealbrand bg-tealbrand-soft ring-1 ring-tealbrand"
                              : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center p-2 mb-2 overflow-hidden">
                            <img src={svc.icon} alt={svc.label} className="w-full h-full object-contain group-hover:scale-105 transition duration-300" />
                          </div>
                          <span className={`text-xs font-medium leading-tight ${active ? "text-tealbrand-ink font-semibold" : "text-slate-700"}`}>
                            {svc.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* RIGHT (5 COLS): KRIPLO AI ASSISTANT LAUNCH CARD */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl bg-navy text-white p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-teal-300">
                  <Sparkles className="w-3.5 h-3.5" /> Kriplo AI Assistant
                </div>
                {analysis && (
                  <button
                    onClick={() => setAiOpen(true)}
                    className="text-[11px] font-semibold text-teal-300 hover:underline"
                  >
                    Reopen Last Result →
                  </button>
                )}
              </div>

              <h2 className="font-head text-2xl font-bold leading-snug">
                Describe your problem. Get DIY steps or verified {city} pros.
              </h2>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAI(query);
                }}
                className="bg-white rounded-2xl p-1.5 flex items-center gap-2"
              >
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. My AC has stopped working"
                  className="flex-1 px-3 py-2 text-sm text-navy placeholder:text-slate-400 bg-transparent focus:outline-none"
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} className="text-slate-400 hover:text-navy p-1">
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="submit"
                  className="bg-tealbrand hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition"
                >
                  Ask <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { label: "Fan slow", text: "The fan is running slow" },
                  { label: "AC not cooling", text: "My AC has stopped cooling" },
                  { label: "Tap leak", text: "Water leaking from bathroom tap" },
                  { label: "Home nurse", text: "Need a home nurse for wound dressing" },
                  { label: "Python code (block)", text: "give me python code for adding two numbers" },
                ].map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => {
                      setQuery(c.text);
                      runAI(c.text);
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
              <div className="font-head font-bold text-sm text-navy flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-tealbrand" /> Our Promises
              </div>
              <ul className="space-y-2 text-xs text-slate-600">
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-tealbrand shrink-0" /> Tier 1–3 background &amp; skill-verified professionals</li>
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-tealbrand shrink-0" /> AI Fair Market Price check before you book</li>
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-tealbrand shrink-0" /> Safe DIY fixes for minor repairs—zero unnecessary visits</li>
              </ul>
            </div>
          </div>
        </div>

        {/* SMOOTH INLINE SERVICE PROVIDERS PANEL */}
        <AnimatePresence>
          {selectedService && selectedServiceMeta && (
            <motion.div
              ref={servicePanelRef}
              initial={{ opacity: 0, y: 18, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.985 }}
              transition={{ duration: 0.45, ease: SMOOTH_EASE }}
              className="rounded-3xl border-2 border-tealbrand/30 bg-slate-50/70 p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src={selectedServiceMeta.icon} alt={selectedServiceMeta.label} className="w-11 h-11 rounded-xl bg-white border border-slate-200 p-1 object-contain" />
                  <div>
                    <h3 className="font-head text-lg font-bold text-navy">
                      {selectedServiceMeta.label} in {city} ({serviceProvs.length})
                    </h3>
                    <p className="text-xs text-slate-500">Showing verified {city} professionals only</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select value={serviceSortBy} onChange={(e) => setServiceSortBy(e.target.value)} className="text-xs bg-white border border-slate-200 rounded-lg px-3 py-1.5 font-medium text-navy">
                    <option value="score">Sort: AI Best Match</option>
                    <option value="price_asc">Price: Low → High</option>
                    <option value="price_desc">Price: High → Low</option>
                    <option value="rating">Highest Rating</option>
                    <option value="jobs">Most Jobs Completed</option>
                  </select>
                  <button onClick={() => setSelectedService(null)} className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-navy transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {loadingService ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse p-4 space-y-3">
                      <div className="h-4 w-2/3 bg-slate-200 rounded" />
                      <div className="h-3 w-1/2 bg-slate-100 rounded" />
                      <div className="h-8 w-full bg-slate-100 rounded-xl mt-4" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence>{!aiOpen && renderCompareTable()}</AnimatePresence>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {serviceProvs.map((p, idx) => renderProCard(p, false, idx))}
                </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>


      </section>

      {/* ==================== APPROACH A: EXPANDING SPOTLIGHT AI WORKSPACE ==================== */}
      <AnimatePresence>
        {aiOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: SMOOTH_EASE }}
            onClick={() => setAiOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 28 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 24 }}
              transition={{ duration: 0.55, ease: SMOOTH_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
            >
              {/* Spotlight Header + Inline Follow-Up Search Bar */}
              <div className="bg-navy text-white px-5 py-4 space-y-3 shrink-0">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <motion.div
                      animate={loadingAI ? { scale: [1, 1.15, 1], opacity: [0.85, 1, 0.85] } : { scale: 1 }}
                      transition={{ repeat: loadingAI ? Infinity : 0, duration: 1.6, ease: "easeInOut" }}
                      className="w-8 h-8 rounded-xl bg-tealbrand/20 border border-teal-400/40 flex items-center justify-center text-teal-300"
                    >
                      <Sparkles className="w-4 h-4" />
                    </motion.div>
                    <div>
                      <div className="font-head font-bold text-sm leading-none">Kriplo AI Assistant</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">Serving {city} · Press Esc to close</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setAiOpen(false)}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                    aria-label="Close AI workspace"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAI(query);
                  }}
                  className="bg-white rounded-2xl p-1.5 flex items-center gap-2"
                >
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ask another repair, care, tutor, or service question..."
                    className="flex-1 px-3 py-2 text-sm text-navy placeholder:text-slate-400 bg-transparent focus:outline-none"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery("")} className="text-slate-400 hover:text-navy p-1">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={loadingAI}
                    className="bg-tealbrand hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    {loadingAI ? "Thinking..." : "Ask Kriplo"} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>

              {/* Spotlight Scrollable Body */}
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-6 bg-slate-50/50">

                {/* SMOOTH MULTI-STAGE THINKING & PROGRESS ANIMATION */}
                <AnimatePresence mode="wait">
                  {loadingAI && (
                    <motion.div
                      key="thinking"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.4, ease: SMOOTH_EASE }}
                      className="space-y-6 py-4"
                    >
                      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5">
                            <span className="relative flex h-3 w-3">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-tealbrand opacity-60" />
                              <span className="relative inline-flex rounded-full h-3 w-3 bg-tealbrand" />
                            </span>
                            <AnimatePresence mode="wait">
                              <motion.span
                                key={thinkingStep}
                                initial={{ opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -5 }}
                                transition={{ duration: 0.35, ease: SMOOTH_EASE }}
                                className="font-semibold text-navy"
                              >
                                {THINKING_STEPS[thinkingStep]}
                              </motion.span>
                            </AnimatePresence>
                          </div>
                          <span className="font-mono text-tealbrand-ink font-semibold">{progressPct}%</span>
                        </div>

                        {/* Smooth Gliding Progress Bar */}
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-navy via-tealbrand to-teal-400"
                            initial={{ width: "8%" }}
                            animate={{ width: `${progressPct}%` }}
                            transition={{ duration: 0.7, ease: SMOOTH_EASE }}
                          />
                        </div>

                        <p className="text-xs text-slate-400">
                          Query: &ldquo;{submittedQuery}&rdquo; in {city}
                        </p>
                      </div>

                      {/* Shimmer Skeleton Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        {[1, 2, 3].map((k) => (
                          <div key={k} className="h-36 rounded-2xl bg-white border border-slate-200 p-4 space-y-3 animate-pulse">
                            <div className="h-4 w-3/4 bg-slate-200 rounded" />
                            <div className="h-3 w-1/2 bg-slate-100 rounded" />
                            <div className="h-8 w-full bg-slate-100 rounded-xl mt-4" />
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {/* SMOOTH REVEAL OF AI DIAGNOSIS + RECOMMENDED PROS */}
                  {!loadingAI && analysis && (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.5, ease: SMOOTH_EASE }}
                      className="space-y-6"
                    >
                      <div className={`rounded-2xl border p-5 ${analysis.safety_alert ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-2 max-w-2xl">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-navy uppercase">{analysis.branch}</span>
                              <span className={`px-2.5 py-0.5 rounded-full font-semibold ${analysis.safety_alert ? "bg-red-600 text-white" : !analysis.is_service_query ? "bg-slate-200 text-slate-700" : "bg-tealbrand-pill text-tealbrand-ink"}`}>
                                {analysis.severity}
                              </span>
                              {analysis.source && <span className="text-slate-400 font-mono text-[11px]">{analysis.source}</span>}
                            </div>
                            <h3 className="font-head text-lg font-bold text-navy flex items-center gap-2">
                              {analysis.safety_alert && <ShieldAlert className="w-5 h-5 text-red-600" />}
                              {!analysis.is_service_query && analysis.branch === "off_topic" && <Ban className="w-4 h-4 text-slate-500" />}
                              {analysis.title}
                            </h3>
                            <p className="text-sm text-slate-600">{analysis.summary}</p>
                            {analysis.steps?.length > 0 && (
                              <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 pt-1">
                                {analysis.steps.map((s, i) => (
                                  <li key={i} className="flex items-start gap-2"><Check className="w-4 h-4 text-tealbrand shrink-0 mt-0.5" /><span>{s}</span></li>
                                ))}
                              </ul>
                            )}
                            {analysis.youtube_url && (
                              <a href={analysis.youtube_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-tealbrand-ink hover:underline pt-1">
                                Watch DIY YouTube Tutorials <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>

                          {analysis.is_service_query && (
                            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 min-w-[200px]">
                              <div className="text-[11px] font-semibold uppercase text-tealbrand-ink">
                                {analysis.safety_alert ? "Emergency" : `${city} Fair Market Band`}
                              </div>
                              <div className="font-head text-2xl font-extrabold text-navy mt-1">
                                {analysis.safety_alert ? "Call 112 / 108" : `₹${analysis.fair_price_min} – ₹${analysis.fair_price_max}`}
                              </div>
                              <div className="text-xs text-slate-500">{analysis.safety_alert ? "DIY blocked" : `per ${analysis.price_unit}`}</div>
                            </div>
                          )}
                        </div>
                      </div>

                      {sortedAiMatched.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="font-head font-bold text-base text-navy">
                                Verified {analysis.service_type.replace("_", " ")}s in {city} ({sortedAiMatched.length})
                              </h4>
                              <p className="text-xs text-slate-500">Automatically compared against the {city} Fair Market Band above</p>
                            </div>
                            <select value={aiSortBy} onChange={(e) => setAiSortBy(e.target.value)} className="text-xs bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-navy font-medium">
                              <option value="score">Sort: Best Match</option>
                              <option value="price_asc">Price: Low → High</option>
                              <option value="price_desc">Price: High → Low</option>
                              <option value="rating">Highest Rating</option>
                              <option value="jobs">Most Jobs Completed</option>
                            </select>
                          </div>
                          <AnimatePresence>{renderCompareTable()}</AnimatePresence>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                            {sortedAiMatched.map((p, idx) => renderProCard(p, true, idx))}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FIRST-LOAD CITY PICKER MODAL */}
      <AnimatePresence>
        {showCityModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: SMOOTH_EASE }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ duration: 0.45, ease: SMOOTH_EASE }}
              className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 shadow-2xl text-center space-y-5"
            >
              <div className="w-12 h-12 rounded-2xl bg-tealbrand-soft text-tealbrand-ink flex items-center justify-center mx-auto">
                <MapPin className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="font-head text-xl font-bold text-navy">Select Your City</h2>
                <p className="text-xs text-slate-500">We&apos;ll show verified professionals and fair prices available strictly in your city.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(["Pune", "Mumbai"] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => handleCityChange(c)}
                    className="p-4 rounded-2xl border-2 border-slate-200 hover:border-tealbrand hover:bg-tealbrand-soft transition space-y-1"
                  >
                    <div className="font-head text-lg font-bold text-navy">{c}</div>
                    <div className="text-[11px] text-slate-500">90+ verified pros</div>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QUOTE CHECKER MODAL */}
      <AnimatePresence>
        {showQuoteModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} onClick={() => setShowQuoteModal(false)} className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 12 }} transition={{ duration: 0.4, ease: SMOOTH_EASE }} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-head text-base font-bold text-navy">AI Fair Quote Checker ({city})</h3>
                <button onClick={() => setShowQuoteModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <form onSubmit={handleQuoteCheck} className="space-y-3">
                <select value={quoteService} onChange={(e) => setQuoteService(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <option value="plumber">Plumber Repair</option><option value="electrician">Electrician / Fan</option><option value="ac_repair">AC Servicing &amp; Repair</option>
                  <option value="carpenter">Carpenter Repair</option><option value="ro_purifier">RO Water Purifier</option><option value="home_nurse">Home Nurse Visit</option><option value="deep_cleaning">Deep Cleaning</option>
                </select>
                <input type="number" value={quoteAmount} onChange={(e) => setQuoteAmount(e.target.value)} placeholder="Quoted price in ₹" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                <button type="submit" className="w-full bg-navy text-white py-2.5 rounded-xl text-xs font-semibold">Check Fair Price</button>
              </form>
              {quoteResult && (
                <div className={`p-3.5 rounded-xl text-xs border ${quoteResult.level === "overcharged" ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-tealbrand-soft border-teal-200 text-tealbrand-ink"}`}>
                  <div className="font-bold">{quoteResult.verdict}</div>
                  <p className="mt-0.5">{quoteResult.message}</p>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MY BOOKINGS MODAL */}
      <AnimatePresence>
        {showBookingsModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} onClick={() => setShowBookingsModal(false)} className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 12 }} transition={{ duration: 0.4, ease: SMOOTH_EASE }} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-head text-base font-bold text-navy">My Bookings ({bookings.length})</h3>
                <button onClick={() => setShowBookingsModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {bookings.map((b) => (
                  <div key={b.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-semibold text-navy">{b.provider_name} · {b.booking_model}</div>
                      <div className="text-slate-500">{b.customer_name} · {b.estimated_price}</div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-tealbrand-pill text-tealbrand-ink font-semibold uppercase">{b.status}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BOOKING MODAL */}
      <AnimatePresence>
        {bookProv && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.form initial={{ opacity: 0, scale: 0.95, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 14 }} transition={{ duration: 0.4, ease: SMOOTH_EASE }} onSubmit={handleBookSubmit} className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
              <div>
                <div className="text-[11px] font-semibold uppercase text-tealbrand-ink">Kriplo Booking · {bookProv.city}</div>
                <h3 className="font-head text-lg font-bold text-navy">{bookProv.name}</h3>
                <p className="text-xs text-slate-500">{bookProv.role} · ₹{bookProv.price_min}–₹{bookProv.price_max}/{bookProv.price_unit}</p>
              </div>
              <input required value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Your Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input required value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="Phone Number" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">Booking Type</div>
                <div className={`grid gap-2 text-xs ${getBookingModels(bookProv.service_type).length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                  {getBookingModels(bookProv.service_type).map((m) => (
                    <button type="button" key={m} onClick={() => setBookingModel(m)} className={`py-2 px-2 rounded-xl border transition ${bookingModel === m ? "border-tealbrand bg-tealbrand-soft font-semibold text-tealbrand-ink" : "border-slate-200 hover:bg-slate-50"}`}>{m}</button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBookProv(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy text-white text-xs font-semibold">Confirm Booking</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* REVIEW MODAL */}
      <AnimatePresence>
        {reviewProv && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.form initial={{ opacity: 0, scale: 0.95, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 14 }} transition={{ duration: 0.4, ease: SMOOTH_EASE }} onSubmit={handleReviewSubmit} className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
              <h3 className="font-head text-lg font-bold text-navy">Review {reviewProv.name}</h3>
              <input required value={revName} onChange={(e) => setRevName(e.target.value)} placeholder="Your Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <select value={revRating} onChange={(e) => setRevRating(Number(e.target.value))} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
              </select>
              <textarea required rows={3} value={revComment} onChange={(e) => setRevComment(e.target.value)} placeholder="Share your experience..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewProv(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy text-white text-xs font-semibold">Post Review</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.35, ease: SMOOTH_EASE }}
            className="fixed bottom-4 right-4 z-[70] bg-navy text-white text-xs px-4 py-3 rounded-xl shadow-lg flex items-center gap-3"
          >
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-teal-300 font-bold">✕</button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
