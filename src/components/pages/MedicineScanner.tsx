import { useState, useRef, useEffect, type ChangeEvent } from "react";
import {
  Pill,
  ShieldCheck,
  ShieldAlert,
  Camera,
  Search,
  Loader2,
  RefreshCw,
  X,
  ArrowRight,
  Upload,
  FileText,
  Sparkles,
  Activity,
  Clock,
  AlertCircle,
  Brain,
} from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { motion, AnimatePresence } from "framer-motion";
import {
  identifyMedicineFromImage,
  identifyMedicineFromQuery,
  loadSamplePrescriptions,
  MedicineScanResponse,
  SamplePrescription,
} from "../../services/medicineScannerService";
import { RxCnnInferenceResult } from "../../services/handwrittenRxCnn";
import { logMedicineScan } from "../../services/dashboardService";

const MEDICINE_PRESETS = [
  { name: "Dolo 650", dosage: "650 mg", desc: "Fever & pain relief" },
  { name: "Augmentin", dosage: "625 mg", desc: "Antibacterial therapy" },
  { name: "Azithrocin", dosage: "500 mg", desc: "Azithromycin Dihydrate" },
  { name: "Maxpro", dosage: "40 mg", desc: "Esomeprazole PPI" },
  { name: "Montair", dosage: "10 mg", desc: "Montelukast Sodium" },
  { name: "Alatrol", dosage: "10 mg", desc: "Cetirizine Hydrochloride" },
];

export default function MedicineScanner() {
  const { activeLanguage } = useLanguage();
  const [scanStream, setScanStream] = useState<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [ocrPreview, setOcrPreview] = useState<string>("");
  const [scannedImageUrl, setScannedImageUrl] = useState<string>("");
  const [cnnResult, setCnnResult] = useState<RxCnnInferenceResult | null>(null);
  const [samples, setSamples] = useState<SamplePrescription[]>([]);
  const [result, setResult] = useState<MedicineScanResponse | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadSamplePrescriptions().then(setSamples);
  }, []);

  const startCamera = async () => {
    setCameraError(false);
    setErrorText(null);
    setCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      setScanStream(stream);
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCameraError(true);
      setCameraActive(false);
      setErrorText("Camera access unavailable. You can upload a prescription image, pick a test sample, or search by name.");
    }
  };

  const stopCamera = () => {
    scanStream?.getTracks().forEach((tr) => tr.stop());
    setScanStream(null);
    setCameraActive(false);
  };

  const handleCapture = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    await processImage(dataUrl);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => processImage(reader.result as string);
    reader.readAsDataURL(file);
  };

  const processImage = async (dataUrl: string) => {
    setLoading(true);
    setErrorText(null);
    setOcrPreview("");
    setCnnResult(null);
    setScannedImageUrl(dataUrl);
    try {
      const { details, extractedText, cnnResult: cnn } = await identifyMedicineFromImage(
        dataUrl,
        activeLanguage.englishName
      );
      setOcrPreview(extractedText);
      setCnnResult(cnn);
      setResult(details);
      stopCamera();
      logMedicineScan({
        medicineName: details?.name || cnn?.topPrediction?.brand || "Scanned Medicine",
        genericName: details?.generic || cnn?.topPrediction?.generic || "",
        dosage: details?.dosage || "",
        frequency: details?.frequency || "",
        ocrText: extractedText || "",
        predictedBrand: cnn?.topPrediction?.brand || "",
        confidence: cnn?.topPrediction?.confidence || 0,
        source: details?.source || "Image Scan / OCR",
        notes: "",
      });
    } catch {
      setErrorText("Unable to process medicine label. Please try a clearer image or enter the medicine name.");
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (text: string) => {
    if (!text.trim()) return;
    setLoading(true);
    setErrorText(null);
    setOcrPreview("");
    setCnnResult(null);
    setScannedImageUrl("");
    try {
      const data = await identifyMedicineFromQuery(text.trim(), activeLanguage.englishName);
      setResult(data);
      logMedicineScan({
        medicineName: data?.name || text.trim(),
        genericName: data?.generic || "",
        dosage: data?.dosage || "",
        frequency: data?.frequency || "",
        ocrText: `Manual search: ${text.trim()}`,
        predictedBrand: "",
        confidence: 1,
        source: data?.source || "Manual Lookup",
        notes: "",
      });
    } catch {
      setErrorText("Medicine lookup failed. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-12 animate-slideUp pb-12">
      {/* ── Header ── */}
      <section className="text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-5 py-2 bg-accent/10 border border-accent/20 text-accent rounded-2xl mb-2">
          <Camera className="w-5 h-5" />
          <span className="text-[11px] font-black uppercase tracking-[0.3em]">Trained Handwritten Rx CNN + OCR</span>
        </div>
        <h1 className="text-5xl lg:text-7xl font-black text-white uppercase tracking-tight">
          Medicine <span className="text-accent italic">Scanner</span>
        </h1>
        <p className="text-xl text-text-secondary font-medium max-w-2xl mx-auto leading-relaxed">
          Scan handwritten doctor prescriptions or printed medicine strips using our trained 78-class CNN model, OCR, and clinical registries.
        </p>
      </section>

      {errorText && (
        <div className="card !p-4 border border-amber-warn/40 bg-amber-warn/10 rounded-2xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-amber-warn shrink-0" />
          <p className="text-sm font-medium text-text-primary">{errorText}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* ── Left: Scanner UI ── */}
        <div className="lg:col-span-5 space-y-8">
          <div className="card !p-0 overflow-hidden bg-[#0A0D14] border-2 border-white/5 shadow-2xl relative min-h-[460px] flex flex-col group">
            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-bg-elevated/50">
              <div className="flex items-center gap-4">
                <div className="w-3 h-3 rounded-full bg-red-alert animate-pulse" />
                <span className="font-mono text-xs text-white uppercase font-black tracking-widest">Active_Optical_Link</span>
              </div>
              {cameraActive && (
                <button
                  onClick={stopCamera}
                  className="p-2 hover:bg-white/10 rounded-2xl transition-all cursor-pointer border-none text-text-dim hover:text-white bg-transparent"
                >
                  <X className="w-6 h-6" />
                </button>
              )}
            </div>

            <div className="flex-1 relative flex items-center justify-center bg-black/40 overflow-hidden p-6">
              {cameraActive && !cameraError ? (
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
              ) : scannedImageUrl ? (
                <div className="text-center space-y-4 w-full">
                  <img
                    src={scannedImageUrl}
                    alt="Scanned prescription"
                    className="max-h-48 mx-auto rounded-2xl border border-white/15 bg-white p-2 object-contain"
                  />
                  <p className="text-xs font-mono text-accent uppercase tracking-widest">Scanned Input Ready</p>
                </div>
              ) : (
                <div className="text-center space-y-6 p-6 relative z-10">
                  <div className="w-20 h-20 bg-accent/10 rounded-[32px] flex items-center justify-center mx-auto border-2 border-accent/20 shadow-2xl group-hover:scale-110 transition-transform duration-500">
                    <FileText className="w-10 h-10 text-accent" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-2xl font-black text-white uppercase tracking-tighter leading-none">Scan Prescription</p>
                    <p className="text-xs text-text-dim font-bold uppercase tracking-widest">
                      CNN (78 Brands · 82.2% Test@1 / 89.6% Test@3) + OCR
                    </p>
                  </div>
                </div>
              )}

              {cameraActive && (
                <>
                  <div className="absolute inset-0 border-[60px] border-black/40 pointer-events-none" />
                  <div className="absolute inset-x-12 top-1/2 -translate-y-1/2 h-1 bg-accent/50 shadow-[0_0_30px_#22D3EE] animate-bounce" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 border-2 border-dashed border-accent/30 rounded-[48px]" />
                </>
              )}
            </div>

            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileUpload} />

            <div className="p-6 bg-bg-elevated/50 border-t border-white/5 flex gap-4">
              {!cameraActive ? (
                <>
                  <button
                    onClick={startCamera}
                    className="flex-1 btn-primary !py-4 justify-center shadow-2xl shadow-accent/20 border-none cursor-pointer"
                  >
                    <Camera className="w-5 h-5" /> <span className="font-black">LIVE CAMERA</span>
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 btn-secondary !py-4 justify-center border-none cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-accent" /> <span className="font-black text-accent">UPLOAD FILE</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={handleCapture}
                  disabled={loading}
                  className="w-full btn-primary !py-4 justify-center !bg-white !text-black shadow-2xl border-none cursor-pointer transition-all active:scale-95"
                >
                  {loading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" /> <span className="text-base font-black">CAPTURE &amp; ANALYZE</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Dataset Test Samples for Evaluator */}
          {samples.length > 0 && (
            <div className="card !p-6 space-y-4 !bg-bg-elevated/25 border border-accent/20">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-accent flex items-center gap-2">
                  <Brain className="w-4 h-4" /> Test Handwritten Prescriptions (Dataset)
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {samples.map((s) => (
                  <button
                    key={s.file}
                    onClick={() => processImage(s.file)}
                    className="p-2.5 rounded-2xl bg-bg-surface border border-white/10 hover:border-accent transition-all cursor-pointer flex flex-col items-center gap-1.5"
                  >
                    <img
                      src={s.file}
                      alt={`Sample ${s.brand}`}
                      className="w-full h-12 object-contain bg-white rounded-lg p-1"
                    />
                    <span className="text-[10px] font-bold text-text-secondary">Test Sample</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="card !p-6 space-y-4 !bg-bg-elevated/20">
            <div className="text-xs font-black uppercase tracking-[0.3em] text-text-dim flex items-center gap-3">
              <div className="w-6 h-[2px] bg-accent" /> Quick Lookup Presets
            </div>
            <div className="grid grid-cols-2 gap-3">
              {MEDICINE_PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => {
                    setSearchQuery(p.name);
                    handleSearch(p.name);
                  }}
                  className="p-4 rounded-2xl bg-bg-surface border border-white/5 text-left hover:border-accent hover:bg-accent/5 transition-all group cursor-pointer shadow-lg"
                >
                  <p className="text-sm font-black text-white group-hover:text-accent transition-colors leading-none">{p.name}</p>
                  <p className="text-[10px] font-black text-text-dim uppercase mt-1.5 tracking-widest">{p.dosage}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Right: Results Feed ── */}
        <div className="lg:col-span-7 space-y-8">
          <div className="card !p-10 space-y-8 bg-bg-elevated/30 border-2 border-border shadow-2xl min-h-[600px] flex flex-col">
            <div className="space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.4em] text-text-dim">Molecular Database Query</p>
              <div className="flex gap-4">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch(searchQuery)}
                  placeholder="Enter brand or generic name (e.g., Aceta, Maxpro, Montair, Dolo 650)..."
                  className="input !h-16 !text-lg !pl-6 !bg-bg-void/50 !border-none shadow-inner"
                />
                <button onClick={() => handleSearch(searchQuery)} className="btn-primary !px-8 border-none cursor-pointer shadow-xl">
                  <Search className="w-6 h-6" />
                </button>
              </div>

              {cnnResult && (
                <div className="p-4 rounded-2xl bg-bg-void/70 border border-accent/30 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[11px] font-black uppercase tracking-widest text-accent flex items-center gap-2">
                      <Brain className="w-4 h-4" /> HandwrittenRxCNN Top-3 Predictions
                    </span>
                    <span className="text-[10px] font-mono text-text-dim">
                      Eval ({cnnResult.metrics.testSamples} test imgs): {(cnnResult.metrics.testTop1 * 100).toFixed(1)}% Top-1 · {(cnnResult.metrics.testTop3 * 100).toFixed(1)}% Top-3
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {cnnResult.top3.map((pred, idx) => (
                      <button
                        key={pred.brand}
                        onClick={() => handleSearch(pred.brand)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          idx === 0
                            ? "bg-accent/15 border-accent text-white"
                            : "bg-bg-surface/60 border-white/10 text-text-secondary hover:border-accent/40"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black">{pred.brand}</span>
                          <span className="text-[11px] font-mono text-accent">{pred.confidence}%</span>
                        </div>
                        <p className="text-[10px] text-text-dim truncate">{pred.generic}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {ocrPreview && (
                <div className="px-4 py-2.5 rounded-xl bg-accent/10 border border-accent/25 text-xs text-text-secondary">
                  <span className="font-black text-accent uppercase tracking-wider mr-2">OCR Extracted:</span>
                  <span className="font-mono">{ocrPreview.slice(0, 140)}</span>
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-col justify-center">
              <AnimatePresence mode="wait">
                {loading ? (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1 flex flex-col items-center justify-center gap-8 py-20">
                    <div className="relative">
                      <RefreshCw className="w-24 h-24 text-accent animate-spin opacity-20" />
                      <Activity className="absolute inset-0 m-auto w-10 h-10 text-accent animate-pulse" />
                    </div>
                    <div className="text-center space-y-2">
                      <p className="text-sm font-black uppercase tracking-[0.4em] text-accent animate-pulse">
                        Running CNN + OCR &amp; Auditing Registry
                      </p>
                      <p className="text-xs text-text-dim font-mono">HANDWRITTEN_RX_CLASSIFIER</p>
                    </div>
                  </motion.div>
                ) : result ? (
                  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 border-b border-white/5 pb-8">
                      <div className="space-y-3">
                        <div className="flex items-center flex-wrap gap-3">
                          <h2 className="text-3xl sm:text-4xl font-black text-white uppercase tracking-tighter leading-none">{result.name}</h2>
                          {result.verified && (
                            <div className="px-3 py-1.5 bg-green-ok/10 border border-green-ok/20 rounded-xl flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-green-ok" />
                              <span className="text-[10px] font-black text-green-ok uppercase tracking-widest">Verified</span>
                            </div>
                          )}
                        </div>
                        <p className="text-lg text-accent font-black uppercase tracking-[0.15em] italic">{result.generic}</p>
                        {result.source && (
                          <p className="text-[11px] font-mono text-text-dim uppercase">Source: {result.source}</p>
                        )}
                      </div>
                      <div className="px-6 py-4 bg-bg-void border border-white/10 rounded-3xl shadow-inner text-center shrink-0">
                        <p className="text-[10px] font-black text-text-dim uppercase mb-1 tracking-widest">Strength</p>
                        <p className="text-xl font-black text-white">{result.dosage}</p>
                      </div>
                    </div>

                    {result.frequency && (
                      <div className="p-5 rounded-2xl bg-accent/5 border border-accent/20 flex items-center gap-3">
                        <Clock className="w-5 h-5 text-accent shrink-0" />
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-widest text-accent">Standard Intake Schedule</p>
                          <p className="text-sm font-semibold text-white mt-0.5">{result.frequency}</p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <p className="text-xs font-black uppercase tracking-[0.25em] text-text-dim">Side Effects</p>
                        <p className="text-sm text-text-secondary font-medium leading-relaxed bg-bg-void/50 p-6 rounded-3xl border border-white/5 shadow-inner">
                          {result.sideEffects}
                        </p>
                      </div>
                      <div className="space-y-3">
                        <p className="text-xs font-black uppercase tracking-[0.25em] text-text-dim">Contraindications</p>
                        <p className="text-sm text-text-secondary font-medium leading-relaxed bg-bg-void/50 p-6 rounded-3xl border border-white/5 shadow-inner">
                          {result.contraindications}
                        </p>
                      </div>
                    </div>

                    <div className="p-7 bg-red-alert/5 border-2 border-red-alert/20 rounded-3xl space-y-5 shadow-2xl">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-red-alert/10 flex items-center justify-center border border-red-alert/20">
                          <ShieldAlert className="w-6 h-6 text-red-alert" />
                        </div>
                        <h4 className="text-xl font-black text-red-alert uppercase tracking-tighter">Adverse Interaction Hub</h4>
                      </div>
                      <div className="space-y-3">
                        {(result.interactions || []).map((i, idx) => (
                          <div key={idx} className="flex items-start gap-4 p-4 bg-red-alert/5 rounded-2xl border border-red-alert/10">
                            <div className="w-7 h-7 rounded-full bg-red-alert/20 flex items-center justify-center shrink-0 mt-0.5">
                              <ArrowRight className="w-4 h-4 text-red-alert" />
                            </div>
                            <div className="space-y-0.5">
                              <p className="text-base font-black text-white uppercase tracking-tight">{i.drug}</p>
                              <p className="text-sm text-text-secondary font-medium">{i.risk}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="flex flex-col items-center gap-8 py-28 opacity-25 group">
                    <div className="relative">
                      <Pill className="w-36 h-36 text-text-dim group-hover:rotate-45 transition-transform duration-700" />
                      <Sparkles className="absolute -top-4 -right-4 w-10 h-10 text-accent animate-pulse" />
                    </div>
                    <div className="text-center space-y-2">
                      <p className="text-2xl font-black uppercase tracking-[0.4em] text-white">System Idle</p>
                      <p className="text-base font-bold">Upload a prescription image, click a test sample, or search a drug name</p>
                    </div>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      <footer className="card !bg-bg-void/40 border-white/5 text-center !p-10 shadow-none rounded-[48px]">
        <div className="flex flex-wrap items-center justify-center gap-12 text-[11px] font-black text-text-dim uppercase tracking-[0.4em]">
          <span className="flex items-center gap-3"><Brain className="w-5 h-5 text-accent" /> 78-Class Trained CNN</span>
          <div className="w-1.5 h-1.5 bg-white/10 rounded-full" />
          <span className="flex items-center gap-3"><ShieldCheck className="w-5 h-5 text-green-ok" /> CDSCO &amp; OpenFDA Registry</span>
          <div className="w-1.5 h-1.5 bg-white/10 rounded-full" />
          <span className="flex items-center gap-3"><Clock className="w-5 h-5 text-blue" /> Real-time Audit</span>
        </div>
      </footer>
    </div>
  );
}
