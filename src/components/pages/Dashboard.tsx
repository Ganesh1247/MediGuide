import React, { useEffect, useState, useCallback } from "react";
import {
  Activity,
  Pill,
  Mic,
  ShieldCheck,
  MessageSquareHeart,
  Edit3,
  Trash2,
  Save,
  X,
  User as UserIcon,
  Droplet,
  HeartPulse,
  Phone,
  Search,
  RefreshCw,
  LogOut,
  Plus,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  DashboardSummary,
  CheckupHistoryItem,
  MedicineHistoryItem,
  VoiceHistoryItem,
  FactHistoryItem,
  ChatHistoryItem,
  fetchDashboardSummary,
  updateUserProfile,
  updateHistoryItem,
  deleteHistoryItem,
  logSymptomCheckup,
} from "../../services/dashboardService";

interface DashboardProps {
  onNavigateToTab?: (tabId: string) => void;
}

type HistoryTab = "checkups" | "medicines" | "voices" | "facts" | "chats";

export const Dashboard: React.FC<DashboardProps> = ({ onNavigateToTab }) => {
  const { user, setUser, logout } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeSection, setActiveSection] = useState<HistoryTab>("checkups");
  const [searchQuery, setSearchQuery] = useState("");

  // Profile editor state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    fullName: "",
    age: 25,
    gender: "Male",
    bloodGroup: "Unknown",
    illnesses: "",
    allergies: "",
    emergencyContact: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Inline item editor state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, any>>({});
  const [savingItem, setSavingItem] = useState(false);

  // Quick manual checkup log modal/drawer
  const [addingNote, setAddingNote] = useState(false);
  const [manualRegion, setManualRegion] = useState("General");
  const [manualSymptoms, setManualSymptoms] = useState("");
  const [manualNotes, setManualNotes] = useState("");

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchDashboardSummary();
      setSummary(data);
      setUser(data.user);
      setProfileForm({
        fullName: data.user.fullName,
        age: data.user.age,
        gender: data.user.gender,
        bloodGroup: data.user.bloodGroup,
        illnesses: data.user.illnesses,
        allergies: data.user.allergies,
        emergencyContact: data.user.emergencyContact,
      });
    } catch (err: any) {
      setError(err?.message || "Could not load dashboard records.");
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await updateUserProfile({
        fullName: profileForm.fullName.trim(),
        age: Number(profileForm.age) || 0,
        gender: profileForm.gender,
        bloodGroup: profileForm.bloodGroup,
        illnesses: profileForm.illnesses.trim() || "None",
        allergies: profileForm.allergies.trim() || "None",
        emergencyContact: profileForm.emergencyContact.trim(),
      });
      setUser(updated);
      setSummary((prev) => (prev ? { ...prev, user: updated } : prev));
      setEditingProfile(false);
    } catch (err: any) {
      setError(err?.message || "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const startEdit = (kind: HistoryTab, id: number, initial: Record<string, any>) => {
    setEditingKey(`${kind}:${id}`);
    setEditDraft(initial);
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setEditDraft({});
  };

  const handleSaveEdit = async (kind: HistoryTab, id: number) => {
    setSavingItem(true);
    try {
      const payload = { ...editDraft };
      if (kind === "checkups" && typeof payload.symptomsText === "string") {
        payload.symptoms = payload.symptomsText
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean);
        delete payload.symptomsText;
      }
      await updateHistoryItem(kind, id, payload);
      setEditingKey(null);
      await loadSummary();
    } catch (err: any) {
      setError(err?.message || "Failed to save edits");
    } finally {
      setSavingItem(false);
    }
  };

  const handleDelete = async (kind: HistoryTab, id: number) => {
    try {
      await deleteHistoryItem(kind, id);
      await loadSummary();
    } catch (err: any) {
      setError(err?.message || "Failed to delete item");
    }
  };

  const handleAddManualCheckup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSymptoms.trim()) return;
    await logSymptomCheckup({
      region: manualRegion.trim() || "General",
      symptoms: manualSymptoms
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      severity: 5,
      duration: "Manual Entry",
      customNotes: manualNotes.trim(),
      emergency: false,
      conditions: [],
      tips: [],
      specialties: [],
    });
    setManualSymptoms("");
    setManualNotes("");
    setAddingNote(false);
    await loadSummary();
  };

  const q = searchQuery.trim().toLowerCase();
  const profile = summary?.user || user;

  const checkups = (summary?.checkups || []).filter(
    (c) =>
      !q ||
      c.region.toLowerCase().includes(q) ||
      c.symptoms.join(" ").toLowerCase().includes(q) ||
      c.customNotes.toLowerCase().includes(q)
  );
  const medicines = (summary?.medicines || []).filter(
    (m) =>
      !q ||
      m.medicineName.toLowerCase().includes(q) ||
      m.genericName.toLowerCase().includes(q) ||
      m.ocrText.toLowerCase().includes(q) ||
      m.notes.toLowerCase().includes(q)
  );
  const voices = (summary?.voices || []).filter(
    (v) =>
      !q ||
      v.transcript.toLowerCase().includes(q) ||
      v.mappedTerm.toLowerCase().includes(q) ||
      v.notes.toLowerCase().includes(q)
  );
  const factChecks = (summary?.factChecks || []).filter(
    (f) =>
      !q ||
      f.claim.toLowerCase().includes(q) ||
      f.verdict.toLowerCase().includes(q) ||
      f.notes.toLowerCase().includes(q)
  );
  const chats = (summary?.chats || []).filter(
    (ch) =>
      !q ||
      ch.userMessage.toLowerCase().includes(q) ||
      ch.assistantResponse.toLowerCase().includes(q) ||
      ch.notes.toLowerCase().includes(q)
  );

  const fmtDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Patient Profile Hero */}
      <section className="rounded-3xl bg-gradient-to-br from-sky-50 via-teal-50 to-white dark:from-slate-900 dark:via-teal-950 dark:to-slate-900 text-slate-900 dark:text-white p-6 sm:p-8 shadow-xl border border-teal-200 dark:border-teal-500/20 transition-colors duration-300">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-teal-100 dark:bg-teal-500/20 border border-teal-300 dark:border-teal-400/30 flex items-center justify-center shrink-0">
              <UserIcon className="w-7 h-7 text-teal-700 dark:text-teal-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {profile?.fullName || profile?.userId || "Patient Profile"}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-100 dark:bg-teal-500/20 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-400/30">
                  @{profile?.userId}
                </span>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-slate-700 dark:text-slate-200">
                <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10">
                  Age: <strong>{profile?.age ?? "—"}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10">
                  Gender: <strong>{profile?.gender || "—"}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 inline-flex items-center gap-1">
                  <Droplet className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                  Blood: <strong>{profile?.bloodGroup || "Unknown"}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 inline-flex items-center gap-1">
                  <HeartPulse className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                  Conditions: <strong>{profile?.illnesses || "None"}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10">
                  Allergies: <strong>{profile?.allergies || "None"}</strong>
                </span>
                {profile?.emergencyContact && (
                  <span className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" />
                    Emergency: <strong>{profile.emergencyContact}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingProfile((p) => !p)}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500/20 dark:hover:bg-teal-500/30 border border-teal-600 dark:border-teal-400/30 text-xs font-bold text-white dark:text-teal-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editingProfile ? "Close Editor" : "Edit Health Profile"}
            </button>
            <button
              type="button"
              onClick={loadSummary}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 border border-rose-200 dark:border-rose-400/30 text-xs font-bold text-rose-700 dark:text-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Inline Profile Editor */}
        {editingProfile && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-6 pt-5 border-t border-teal-200 dark:border-white/15 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-slate-900 dark:text-white"
          >
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Full Name</label>
              <input
                type="text"
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Age</label>
              <input
                type="number"
                value={profileForm.age}
                onChange={(e) => setProfileForm({ ...profileForm, age: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Gender</label>
              <select
                value={profileForm.gender}
                onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Blood Group</label>
              <select
                value={profileForm.bloodGroup}
                onChange={(e) => setProfileForm({ ...profileForm, bloodGroup: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              >
                {["Unknown", "O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Illnesses / Conditions</label>
              <input
                type="text"
                value={profileForm.illnesses}
                onChange={(e) => setProfileForm({ ...profileForm, illnesses: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Allergies</label>
              <input
                type="text"
                value={profileForm.allergies}
                onChange={(e) => setProfileForm({ ...profileForm, allergies: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase text-teal-800 dark:text-teal-200 mb-1">Emergency Contact</label>
              <input
                type="text"
                value={profileForm.emergencyContact}
                onChange={(e) => setProfileForm({ ...profileForm, emergencyContact: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? "Saving..." : "Save Profile"}
              </button>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-white font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Stat Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { id: "checkups" as HistoryTab, label: "Checkups", count: summary?.checkups.length ?? 0, icon: Activity, color: "text-teal-500" },
          { id: "medicines" as HistoryTab, label: "Medicine OCR", count: summary?.medicines.length ?? 0, icon: Pill, color: "text-cyan-500" },
          { id: "voices" as HistoryTab, label: "Voice Notes", count: summary?.voices.length ?? 0, icon: Mic, color: "text-indigo-500" },
          { id: "facts" as HistoryTab, label: "Fact Checks", count: summary?.factChecks.length ?? 0, icon: ShieldCheck, color: "text-emerald-500" },
          { id: "chats" as HistoryTab, label: "Clinical Chats", count: summary?.chats.length ?? 0, icon: MessageSquareHeart, color: "text-rose-500" },
        ].map((card) => {
          const Icon = card.icon;
          const active = activeSection === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveSection(card.id)}
              className={`p-4 rounded-2xl border text-left transition-all ${
                active
                  ? "bg-teal-50/70 dark:bg-teal-950/30 border-teal-500 shadow-sm"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-teal-400/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-5 h-5 ${card.color}`} />
                <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{card.count}</span>
              </div>
              <div className="mt-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">{card.label}</div>
            </button>
          );
        })}
      </div>

      {/* Search & Action Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search checkups, medicine OCR transcripts, voice logs, chats..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAddingNote((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Manual Checkup
          </button>
          {onNavigateToTab && (
            <>
              <button
                type="button"
                onClick={() => onNavigateToTab("symptom")}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-teal-500 cursor-pointer"
              >
                New Symptom Check
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTab("medicine")}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-teal-500 cursor-pointer"
              >
                Scan Medicine
              </button>
            </>
          )}
        </div>
      </div>

      {addingNote && (
        <form
          onSubmit={handleAddManualCheckup}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-teal-500/40 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            type="text"
            value={manualRegion}
            onChange={(e) => setManualRegion(e.target.value)}
            placeholder="Body Region (e.g. Chest)"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <input
            type="text"
            value={manualSymptoms}
            onChange={(e) => setManualSymptoms(e.target.value)}
            placeholder="Symptoms (comma-separated)"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
            required
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Notes"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold">
              Add
            </button>
          </div>
        </form>
      )}

      {/* Records List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading your SQL health history...</div>
        ) : (
          <>
            {activeSection === "checkups" &&
              (checkups.length === 0 ? (
                <EmptyState label="No symptom checkups recorded yet." onAction={() => onNavigateToTab?.("symptom")} actionLabel="Run Symptom Check" />
              ) : (
                checkups.map((item: CheckupHistoryItem) => {
                  const isEditing = editingKey === `checkups:${item.id}`;
                  return (
                    <div key={item.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-500/15 text-teal-600 dark:text-teal-300">
                              {item.region}
                            </span>
                            <span className="text-xs text-slate-500">{fmtDate(item.createdAt)}</span>
                            {item.emergency && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-500">
                                Emergency Flag
                              </span>
                            )}
                          </div>
                          {!isEditing && (
                            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                              Symptoms: {item.symptoms.join(", ") || "—"}
                            </p>
                          )}
                        </div>
                        <RecordActions
                          isEditing={isEditing}
                          saving={savingItem}
                          onEdit={() =>
                            startEdit("checkups", item.id, {
                              region: item.region,
                              symptomsText: item.symptoms.join(", "),
                              severity: item.severity,
                              duration: item.duration,
                              customNotes: item.customNotes,
                            })
                          }
                          onSave={() => handleSaveEdit("checkups", item.id)}
                          onCancel={cancelEdit}
                          onDelete={() => handleDelete("checkups", item.id)}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={editDraft.region || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, region: e.target.value })}
                            placeholder="Region"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.duration || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, duration: e.target.value })}
                            placeholder="Duration"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.symptomsText || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, symptomsText: e.target.value })}
                            placeholder="Symptoms (comma-separated)"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                          <textarea
                            rows={2}
                            value={editDraft.customNotes || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, customNotes: e.target.value })}
                            placeholder="Custom notes"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                        </div>
                      ) : (
                        <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                          <div>
                            Severity: <strong>{item.severity}/10</strong> • Duration: <strong>{item.duration}</strong>
                            {item.conditions?.[0] && (
                              <>
                                {" "}
                                • Top Assessment: <strong>{item.conditions[0].name}</strong>
                              </>
                            )}
                          </div>
                          {item.customNotes && <p className="italic">Notes: {item.customNotes}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}

            {activeSection === "medicines" &&
              (medicines.length === 0 ? (
                <EmptyState label="No uploaded medicine scans or OCR transcripts yet." onAction={() => onNavigateToTab?.("medicine")} actionLabel="Open Medicine Scanner" />
              ) : (
                medicines.map((item: MedicineHistoryItem) => {
                  const isEditing = editingKey === `medicines:${item.id}`;
                  return (
                    <div key={item.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                              {item.source || "Scanner"}
                            </span>
                            <span className="text-xs text-slate-500">{fmtDate(item.createdAt)}</span>
                          </div>
                          {!isEditing && (
                            <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                              {item.medicineName} {item.genericName ? `(${item.genericName})` : ""}
                            </h3>
                          )}
                        </div>
                        <RecordActions
                          isEditing={isEditing}
                          saving={savingItem}
                          onEdit={() =>
                            startEdit("medicines", item.id, {
                              medicineName: item.medicineName,
                              genericName: item.genericName,
                              dosage: item.dosage,
                              frequency: item.frequency,
                              ocrText: item.ocrText,
                              notes: item.notes,
                            })
                          }
                          onSave={() => handleSaveEdit("medicines", item.id)}
                          onCancel={cancelEdit}
                          onDelete={() => handleDelete("medicines", item.id)}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={editDraft.medicineName || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, medicineName: e.target.value })}
                            placeholder="Medicine Name"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.genericName || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, genericName: e.target.value })}
                            placeholder="Generic Name"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.dosage || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, dosage: e.target.value })}
                            placeholder="Dosage"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.frequency || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, frequency: e.target.value })}
                            placeholder="Frequency"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <textarea
                            rows={2}
                            value={editDraft.ocrText || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, ocrText: e.target.value })}
                            placeholder="Uploaded Medicine Transcript (OCR)"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                          <input
                            type="text"
                            value={editDraft.notes || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                            placeholder="Personal Notes"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                        </div>
                      ) : (
                        <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                          <div>
                            Dosage: <strong>{item.dosage || "—"}</strong> • Frequency: <strong>{item.frequency || "—"}</strong>
                            {item.predictedBrand && (
                              <>
                                {" "}
                                • Visual Model: <strong>{item.predictedBrand}</strong> ({Math.round((item.confidence || 0) * 100)}%)
                              </>
                            )}
                          </div>
                          {item.ocrText && (
                            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 font-mono text-[11px] whitespace-pre-wrap">
                              Transcript: {item.ocrText}
                            </div>
                          )}
                          {item.notes && <p className="italic">Notes: {item.notes}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}

            {activeSection === "voices" &&
              (voices.length === 0 ? (
                <EmptyState label="No voice symptom transcripts recorded yet." onAction={() => onNavigateToTab?.("voice")} actionLabel="Open Voice Checker" />
              ) : (
                voices.map((item: VoiceHistoryItem) => {
                  const isEditing = editingKey === `voices:${item.id}`;
                  return (
                    <div key={item.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            {item.language || "English"}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">{fmtDate(item.createdAt)}</span>
                        </div>
                        <RecordActions
                          isEditing={isEditing}
                          saving={savingItem}
                          onEdit={() =>
                            startEdit("voices", item.id, {
                              transcript: item.transcript,
                              mappedTerm: item.mappedTerm,
                              suggestedRegion: item.suggestedRegion,
                              notes: item.notes,
                            })
                          }
                          onSave={() => handleSaveEdit("voices", item.id)}
                          onCancel={cancelEdit}
                          onDelete={() => handleDelete("voices", item.id)}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <textarea
                            rows={2}
                            value={editDraft.transcript || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, transcript: e.target.value })}
                            placeholder="Voice Transcript"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                          <input
                            type="text"
                            value={editDraft.mappedTerm || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, mappedTerm: e.target.value })}
                            placeholder="Mapped Clinical Term"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.suggestedRegion || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, suggestedRegion: e.target.value })}
                            placeholder="Body Region"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.notes || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                            placeholder="Notes"
                            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:col-span-2"
                          />
                        </div>
                      ) : (
                        <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">“{item.transcript}”</p>
                          <div>
                            Mapped Term: <strong>{item.mappedTerm}</strong> • Region: <strong>{item.suggestedRegion}</strong>
                          </div>
                          {item.notes && <p className="italic">Notes: {item.notes}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}

            {activeSection === "facts" &&
              (factChecks.length === 0 ? (
                <EmptyState label="No medical fact checks audited yet." onAction={() => onNavigateToTab?.("fact")} actionLabel="Open Fact Checker" />
              ) : (
                factChecks.map((item: FactHistoryItem) => {
                  const isEditing = editingKey === `facts:${item.id}`;
                  return (
                    <div key={item.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                            {item.verdict}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">{fmtDate(item.createdAt)}</span>
                        </div>
                        <RecordActions
                          isEditing={isEditing}
                          saving={savingItem}
                          onEdit={() =>
                            startEdit("facts", item.id, {
                              claim: item.claim,
                              verdict: item.verdict,
                              notes: item.notes,
                            })
                          }
                          onSave={() => handleSaveEdit("facts", item.id)}
                          onCancel={cancelEdit}
                          onDelete={() => handleDelete("facts", item.id)}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-3 space-y-2">
                          <input
                            type="text"
                            value={editDraft.claim || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, claim: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.verdict || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, verdict: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.notes || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                            placeholder="Personal notes"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                        </div>
                      ) : (
                        <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.claim}</p>
                          <p>{item.explanation}</p>
                          {item.notes && <p className="italic">Notes: {item.notes}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}

            {activeSection === "chats" &&
              (chats.length === 0 ? (
                <EmptyState label="No Clinical AI chat history saved yet. Ask the Clinical AI Assistant at the bottom right!" />
              ) : (
                chats.map((item: ChatHistoryItem) => {
                  const isEditing = editingKey === `chats:${item.id}`;
                  return (
                    <div key={item.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/15 text-rose-600 dark:text-rose-300">
                            {item.provider}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">{fmtDate(item.createdAt)}</span>
                        </div>
                        <RecordActions
                          isEditing={isEditing}
                          saving={savingItem}
                          onEdit={() =>
                            startEdit("chats", item.id, {
                              userMessage: item.userMessage,
                              assistantResponse: item.assistantResponse,
                              notes: item.notes,
                            })
                          }
                          onSave={() => handleSaveEdit("chats", item.id)}
                          onCancel={cancelEdit}
                          onDelete={() => handleDelete("chats", item.id)}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-3 space-y-2">
                          <input
                            type="text"
                            value={editDraft.userMessage || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, userMessage: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <textarea
                            rows={3}
                            value={editDraft.assistantResponse || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, assistantResponse: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                          <input
                            type="text"
                            value={editDraft.notes || ""}
                            onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                            placeholder="Notes"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          />
                        </div>
                      ) : (
                        <div className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">You: {item.userMessage}</p>
                          <p className="whitespace-pre-wrap">{item.assistantResponse}</p>
                          {item.notes && <p className="italic">Notes: {item.notes}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}
          </>
        )}
      </div>
    </div>
  );
};

const RecordActions: React.FC<{
  isEditing: boolean;
  saving: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
}> = ({ isEditing, saving, onEdit, onSave, onCancel, onDelete }) => (
  <div className="flex items-center gap-1.5">
    {isEditing ? (
      <>
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-xs font-bold flex items-center gap-1"
        >
          <Save className="w-3.5 h-3.5" />
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-bold flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          Cancel
        </button>
      </>
    ) : (
      <>
        <button
          type="button"
          onClick={onEdit}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-teal-500 transition-colors"
          title="Edit record"
        >
          <Edit3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-500 transition-colors"
          title="Delete record"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </>
    )}
  </div>
);

const EmptyState: React.FC<{ label: string; actionLabel?: string; onAction?: () => void }> = ({
  label,
  actionLabel,
  onAction,
}) => (
  <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3 bg-white/50 dark:bg-slate-900/40">
    <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
