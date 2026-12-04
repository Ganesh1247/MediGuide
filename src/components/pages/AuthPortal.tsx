import React, { useState } from "react";
import {
  ShieldCheck,
  UserPlus,
  LogIn,
  Lock,
  User,
  HeartPulse,
  AlertCircle,
  Eye,
  EyeOff,
  Activity,
  Droplet,
  Phone,
  Stethoscope,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";

interface AuthPortalProps {
  onAuthSuccess?: () => void;
}

const COMMON_ILLNESS_CHIPS = [
  "None",
  "Diabetes",
  "Hypertension",
  "Asthma",
  "Thyroid Disorder",
  "Migraine",
  "Heart Condition",
  "Arthritis",
];

const BLOOD_GROUPS = ["Unknown", "O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

export const AuthPortal: React.FC<AuthPortalProps> = ({ onAuthSuccess }) => {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");

  // Login & shared credentials
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // First-time signup health profile fields
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("25");
  const [gender, setGender] = useState("Male");
  const [bloodGroup, setBloodGroup] = useState("Unknown");
  const [illnesses, setIllnesses] = useState("None");
  const [allergies, setAllergies] = useState("None");
  const [emergencyContact, setEmergencyContact] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const toggleIllnessChip = (chip: string) => {
    if (chip === "None") {
      setIllnesses("None");
      return;
    }
    const current = illnesses
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== "none");

    const exists = current.some((c) => c.toLowerCase() === chip.toLowerCase());
    const updated = exists
      ? current.filter((c) => c.toLowerCase() !== chip.toLowerCase())
      : [...current, chip];

    setIllnesses(updated.length > 0 ? updated.join(", ") : "None");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedUser = userId.trim();
    if (!trimmedUser) {
      setError("Please enter a User ID / Username.");
      return;
    }
    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }

    if (mode === "signup") {
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      if (!fullName.trim()) {
        setError("Please enter your full name.");
        return;
      }
      const parsedAge = Number(age);
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
        setError("Please enter a valid age between 0 and 130.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(trimmedUser, password);
      } else {
        await signup({
          userId: trimmedUser,
          password,
          fullName: fullName.trim(),
          age: Number(age) || 25,
          gender,
          bloodGroup,
          illnesses: illnesses.trim() || "None",
          allergies: allergies.trim() || "None",
          emergencyContact: emergencyContact.trim(),
        });
      }
      onAuthSuccess?.();
    } catch (err: any) {
      setError(err?.message || "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center py-6 px-3 sm:px-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Clinical Intro Panel */}
        <div className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-sky-50 via-teal-50 to-white dark:from-slate-900 dark:via-teal-950 dark:to-slate-900 text-slate-900 dark:text-white p-7 sm:p-8 flex flex-col justify-between shadow-2xl border border-teal-200 dark:border-teal-500/20 transition-colors duration-300">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-100 dark:bg-teal-500/15 border border-teal-300 dark:border-teal-400/30 text-teal-800 dark:text-teal-300 text-xs font-bold tracking-wider uppercase mb-5">
              <ShieldCheck className="w-4 h-4" />
              SQL-Backed Personal Health Vault
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight leading-tight text-slate-900 dark:text-white">
              Welcome to <span className="text-teal-600 dark:text-teal-400">Medizen Ai</span>
            </h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with your User ID &amp; password or create your personal health profile to unlock the 3D Body Navigator, Medicine Scanner, Voice Symptom Checker, Clinical AI Chat, and your editable Health Dashboard.
            </p>

            <div className="mt-7 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-500/15 border border-teal-300 dark:border-teal-400/25 flex items-center justify-center shrink-0">
                  <HeartPulse className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Baseline Health Context</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Your age, gender, existing illnesses, and allergies personalize every checkup.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-cyan-100 dark:bg-cyan-500/15 border border-cyan-300 dark:border-cyan-400/25 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4 text-cyan-700 dark:text-cyan-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Full Activity History</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Every uploaded medicine transcript, symptom checkup, voice note, and AI chat is saved in SQLite and fully editable.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/25 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Private Credentials</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Salted scrypt password hashing with secure signed session tokens.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-teal-200/80 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-400">
            First time here? Choose <strong className="text-teal-700 dark:text-teal-300">First-Time Sign Up</strong> to register your User ID, password, and health details.
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 flex flex-col justify-center">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all ${
                mode === "login"
                  ? "bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <LogIn className="w-4 h-4" />
              Existing User Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all ${
                mode === "signup"
                  ? "bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              First-Time Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Credentials Row */}
            <div className={`grid grid-cols-1 ${mode === "signup" ? "sm:grid-cols-2" : ""} gap-4`}>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  User ID / Username *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="e.g. ganesh_01"
                    autoComplete="username"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    required
                  />
                </div>
              </div>

              {mode === "signup" && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ganesh Koila"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    required
                  />
                </div>
              )}
            </div>

            {/* Password Row */}
            <div className={`grid grid-cols-1 ${mode === "signup" ? "sm:grid-cols-2" : ""} gap-4`}>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (min 4 chars)"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === "signup" && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            {/* First-time Health Intake Fields */}
            {mode === "signup" && (
              <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  <Stethoscope className="w-4 h-4" />
                  Basic Health Details
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Age (Years) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={130}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Gender *
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                      <option value="Prefer not to say">Prefer not to say</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      <span className="inline-flex items-center gap-1">
                        <Droplet className="w-3.5 h-3.5 text-rose-500" />
                        Blood Group
                      </span>
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Existing Illnesses / Conditions
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {COMMON_ILLNESS_CHIPS.map((chip) => {
                      const active = illnesses
                        .split(",")
                        .map((s) => s.trim().toLowerCase())
                        .includes(chip.toLowerCase());
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => toggleIllnessChip(chip)}
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                            active
                              ? "bg-teal-600 text-white border-teal-600"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400"
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={illnesses}
                    onChange={(e) => setIllnesses(e.target.value)}
                    placeholder="Comma-separated conditions (or None)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Known Allergies
                    </label>
                    <input
                      type="text"
                      value={allergies}
                      onChange={(e) => setAllergies(e.target.value)}
                      placeholder="e.g. Penicillin, Peanuts, None"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-teal-500" />
                        Emergency Contact
                      </span>
                    </label>
                    <input
                      type="text"
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      placeholder="Name & Phone Number"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 text-white font-bold text-sm shadow-lg shadow-teal-500/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2 mt-2"
            >
              {submitting ? (
                <span>Authenticating...</span>
              ) : mode === "login" ? (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Sign In to Medizen Ai</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Create Health Profile &amp; Continue</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
