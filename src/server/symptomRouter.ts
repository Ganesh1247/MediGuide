import express from "express";
import { Type } from "@google/genai";
import { aiClient, groqJsonFallback, hasConfiguredGeminiKey } from "./aiClients";

interface ClinicalConditionRule {
  regionKeywords: string[];
  symptomKeywords: string[];
  emergencyTriggers?: string[];
  name: string;
  baseProbability: number;
  explanation: string;
  urgency: "Critical" | "High" | "Moderate" | "Low";
  tips: string[];
  specialties: string[];
}

const CLINICAL_CONDITION_RULES: ClinicalConditionRule[] = [
  {
    regionKeywords: ["chest", "heart"],
    symptomKeywords: ["chest pain", "radiat", "palpitation", "shortness of breath", "pressure", "tight"],
    emergencyTriggers: ["chest pain", "shortness of breath", "radiat"],
    name: "Acute Cardiopulmonary Strain / Angina",
    baseProbability: 74,
    explanation: "Thoracic tightness or pain with breathlessness can reflect myocardial ischemia or acute pulmonary strain.",
    urgency: "Critical",
    tips: [
      "Sit upright in a calm, supported posture to ease breathing.",
      "Stop all physical exertion immediately and loosen tight collars.",
      "Call 108 or emergency services if chest pressure lasts more than 5–10 minutes.",
    ],
    specialties: ["Cardiologist", "Emergency Medicine Specialist"],
  },
  {
    regionKeywords: ["chest", "heart"],
    symptomKeywords: ["cough", "shortness of breath", "wheez"],
    name: "Acute Bronchitis / Reactive Airway Irritation",
    baseProbability: 64,
    explanation: "Inflammation of the bronchial airways causing persistent coughing and airflow resistance.",
    urgency: "Moderate",
    tips: [
      "Stay well hydrated with warm fluids to loosen airway secretions.",
      "Avoid smoke, dust, and cold dry air exposure.",
      "Monitor breathing rate and oxygen levels if a pulse oximeter is available.",
    ],
    specialties: ["Pulmonologist", "General Physician"],
  },
  {
    regionKeywords: ["head", "brain"],
    symptomKeywords: ["headache", "dizzy", "dizziness", "confusion", "numbness"],
    emergencyTriggers: ["confusion", "numbness", "severe headache"],
    name: "Vascular Migraine / Neurovascular Syndrome",
    baseProbability: 78,
    explanation: "Trigeminal-vascular activation producing throbbing head pain, dizziness, and sensory sensitivity.",
    urgency: "High",
    tips: [
      "Rest in a dark, quiet room away from bright screens.",
      "Apply a cool compress gently across the forehead or temples.",
      "Hydrate steadily; seek urgent care if sudden confusion or facial droop appears.",
    ],
    specialties: ["Neurologist", "General Physician"],
  },
  {
    regionKeywords: ["eyes", "vision"],
    symptomKeywords: ["blurry", "double vision", "eye pain", "light sensitivity"],
    emergencyTriggers: ["double vision"],
    name: "Acute Ocular Strain / Refractive or Inflammatory Irritant",
    baseProbability: 72,
    explanation: "Corneal dryness, ciliary spasm, or optic pathway irritation affecting visual clarity.",
    urgency: "Moderate",
    tips: [
      "Rest your eyes from digital displays using the 20-20-20 rule.",
      "Avoid rubbing the eyes; use preservative-free lubricating drops if dry.",
      "Seek urgent ophthalmic review for sudden double vision or severe eye pain.",
    ],
    specialties: ["Ophthalmologist", "Optometrist"],
  },
  {
    regionKeywords: ["ears", "hearing"],
    symptomKeywords: ["hearing", "tinnitus", "ear ache", "vertigo"],
    name: "Vestibular Labyrinthitis / Otitis Media",
    baseProbability: 73,
    explanation: "Middle or inner ear inflammation disrupting auditory conduction and balance signals.",
    urgency: "Moderate",
    tips: [
      "Avoid inserting cotton swabs or sharp objects into the ear canal.",
      "Change head positions slowly to minimize spinning vertigo episodes.",
      "Keep the outer ear dry until evaluated by a clinician.",
    ],
    specialties: ["ENT Specialist (Otolaryngologist)", "General Physician"],
  },
  {
    regionKeywords: ["neck", "throat"],
    symptomKeywords: ["sore throat", "swollen", "neck stiffness", "swallowing"],
    emergencyTriggers: ["neck stiffness"],
    name: "Acute Pharyngitis / Cervical Myofascial Strain",
    baseProbability: 76,
    explanation: "Mucosal throat inflammation or cervical muscle tension causing soreness and swallowing discomfort.",
    urgency: "Moderate",
    tips: [
      "Gargle gently with warm saline water and stay hydrated.",
      "Support the neck in a neutral posture and avoid sudden twisting.",
      "Seek urgent medical evaluation if fever accompanies severe neck stiffness.",
    ],
    specialties: ["ENT Specialist", "General Physician"],
  },
  {
    regionKeywords: ["abdomen", "digestion", "stomach"],
    symptomKeywords: ["stomach pain", "bloating", "nausea", "indigestion"],
    name: "Acute Gastritis / Functional Dyspepsia",
    baseProbability: 82,
    explanation: "Gastric mucosal irritation or acid hypersecretion causing upper abdominal pain, nausea, and bloating.",
    urgency: "Moderate",
    tips: [
      "Sip small amounts of plain water or oral rehydration solution slowly.",
      "Keep torso elevated 30° after eating and avoid spicy, acidic, or fried foods.",
      "Monitor for persistent vomiting, high fever, or localized right-lower pain.",
    ],
    specialties: ["Gastroenterologist", "Internal Medicine Specialist"],
  },
  {
    regionKeywords: ["pelvis", "hips"],
    symptomKeywords: ["lower abdominal", "hip stiffness", "urinary", "groin"],
    name: "Pelvic Musculoskeletal Strain / Lower Urinary Irritation",
    baseProbability: 70,
    explanation: "Hip flexor strain or lower pelvic/urinary tract irritation causing localized discomfort.",
    urgency: "Moderate",
    tips: [
      "Maintain steady oral hydration throughout the day.",
      "Avoid heavy lifting or high-impact hip rotation until pain settles.",
      "Consult a clinician promptly if urinary burning or fever develops.",
    ],
    specialties: ["Urologist", "Orthopedic Specialist", "General Physician"],
  },
  {
    regionKeywords: ["back", "spine"],
    symptomKeywords: ["back pain", "spinal", "nerve pain", "sciatica"],
    name: "Lumbar Myofascial Strain / Sciatic Nerve Compression",
    baseProbability: 80,
    explanation: "Paraspinal muscle spasm or intervertebral disc pressure irritating lumbar nerve roots.",
    urgency: "Moderate",
    tips: [
      "Maintain neutral spine alignment and avoid prolonged slouching.",
      "Alternate warm packs and cold compresses for 15-minute intervals.",
      "Seek urgent care if leg weakness or bowel/bladder changes occur.",
    ],
    specialties: ["Orthopedic Spine Specialist", "Physiotherapist"],
  },
  {
    regionKeywords: ["arm", "hands", "wrist", "shoulder"],
    symptomKeywords: ["joint pain", "weakness", "numbness", "stiffness", "tingling", "radiating"],
    emergencyTriggers: ["radiating"],
    name: "Upper Extremity Tendinopathy / Peripheral Nerve Entrapment",
    baseProbability: 74,
    explanation: "Rotator cuff, elbow, or carpal tunnel tendon inflammation irritating local motor and sensory nerves.",
    urgency: "Low",
    tips: [
      "Rest the affected arm/wrist from repetitive strain and heavy gripping.",
      "Apply a cool pack wrapped in cloth for 15 minutes over tender joints.",
      "If left arm numbness accompanies chest tightness, seek emergency care immediately.",
    ],
    specialties: ["Orthopedic Specialist", "Neurologist"],
  },
  {
    regionKeywords: ["leg", "feet", "ankle", "knee"],
    symptomKeywords: ["calf", "swollen", "knee", "numb", "heel", "arch", "cramp"],
    name: "Lower Extremity Ligament Strain / Joint Overload",
    baseProbability: 76,
    explanation: "Muscular cramping, ligament sprain, or synovial inflammation in weight-bearing lower joints.",
    urgency: "Low",
    tips: [
      "Elevate the leg slightly while resting to reduce localized swelling.",
      "Apply a cold compress for 15 minutes and avoid high-impact weight bearing.",
      "Seek prompt care for sudden one-sided hot calf swelling or inability to walk.",
    ],
    specialties: ["Orthopedic Specialist", "Sports Medicine Physician"],
  },
];

export function scoreSymptomsLocally(region: string, symptoms: string[], severity: number, duration: string) {
  const regionNorm = (region || "").toLowerCase();
  const sympText = symptoms.map((s) => s.toLowerCase()).join(" ");
  const sevNum = Math.min(Math.max(Number(severity) || 0, 0), 4);

  const scored = CLINICAL_CONDITION_RULES.map((rule) => {
    let score = 0;
    if (rule.regionKeywords.some((k) => regionNorm.includes(k))) score += 45;
    for (const sk of rule.symptomKeywords) {
      if (sympText.includes(sk)) score += 18;
    }
    if (score === 0) return null;

    const prob = Math.min(94, Math.round(rule.baseProbability * 0.65 + Math.min(score, 85) * 0.35 + sevNum * 3));
    const triggerHit = (rule.emergencyTriggers || []).some((t) => sympText.includes(t));
    const isCritical = rule.urgency === "Critical" || (triggerHit && sevNum >= 3);

    return {
      rule,
      score,
      probability: prob,
      isCritical,
    };
  })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      emergency: sevNum >= 4,
      emergencyReason:
        sevNum >= 4
          ? "CRITICAL SEVERITY REPORTED: High-intensity acute symptoms require immediate in-person clinical evaluation."
          : "Symptoms appear stable based on baseline triage rules. Monitor changes closely.",
      conditions: [
        {
          name: `Localized Somatosensory Strain (${region || "Selected Region"})`,
          probability: 68 + sevNum * 4,
          explanation: "Localized musculoskeletal or mild inflammatory tissue response in the selected anatomical region.",
          urgency: sevNum >= 3 ? "Moderate" : "Low",
        },
      ],
      dynamicTips: [
        "Rest the affected area and avoid strenuous movement.",
        "Maintain steady hydration and monitor symptom progression over the next few hours.",
        "Consult a licensed physician if symptoms intensify or fail to improve.",
      ],
      recommendedSpecialties: ["General Physician", "Internal Medicine Specialist"],
    };
  }

  const top = scored[0];
  const emergency = top.isCritical || sevNum >= 4 || (sympText.includes("chest") && sympText.includes("breath"));
  const emergencyReason = emergency
    ? `HIGH PRIORITY ALERT: Reported ${region} symptoms (${symptoms.slice(0, 2).join(", ")}) at severity level ${sevNum}/4 warrant prompt emergency clinical evaluation.`
    : `Triage assessment indicates stable to moderate risk (${duration || "recent onset"}). Continue monitoring and schedule a medical consultation if persistent.`;

  return {
    emergency,
    emergencyReason,
    conditions: scored.slice(0, 3).map((item) => ({
      name: item.rule.name,
      probability: item.probability,
      explanation: item.rule.explanation,
      urgency: item.isCritical ? "Critical" : item.rule.urgency,
    })),
    dynamicTips: top.rule.tips,
    recommendedSpecialties: top.rule.specialties,
  };
}

export function createSymptomRouter() {
  const router = express.Router();

  router.post(["/api/analyze-symptoms", "/analyze-symptoms"], async (req, res) => {
    const { region, symptoms, severity, duration, customSymptom, language } = req.body || {};
    const formattedSymptoms = [...(symptoms || []), ...(customSymptom ? [customSymptom] : [])].filter(Boolean);

    if (formattedSymptoms.length === 0) {
      return res.status(400).json({ error: "No symptoms provided for analysis." });
    }

    const prompt = `Analyze symptoms for regional area "${region}".
Symptoms reported: ${formattedSymptoms.join(", ")}.
User-reported severity (0 to 4 scale, where 4 is critical): ${severity}.
Estimated duration: ${duration || "unspecified"}.
Target response language: ${language || "English"}.`;

    const symptomSystemInstruction = `You are a precise clinical emergency triage assistant. Output strictly valid JSON in ${language || "English"} with:
{
  "emergency": boolean,
  "emergencyReason": string,
  "conditions": [{"name": string, "probability": number, "explanation": string, "urgency": "Critical"|"High"|"Moderate"|"Low"}],
  "dynamicTips": [string, string, string],
  "recommendedSpecialties": [string]
}`;

    if (hasConfiguredGeminiKey()) {
      try {
        const response = await aiClient.models.generateContent({
          model: "gemini-2.5-flash",
          contents: prompt,
          config: {
            systemInstruction: symptomSystemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                emergency: { type: Type.BOOLEAN },
                emergencyReason: { type: Type.STRING },
                conditions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      probability: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                      urgency: { type: Type.STRING },
                    },
                    required: ["name", "probability", "explanation", "urgency"],
                  },
                },
                dynamicTips: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedSpecialties: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["emergency", "emergencyReason", "conditions", "dynamicTips", "recommendedSpecialties"],
            },
          },
        });
        const data = JSON.parse(response.text || "{}");
        if (Array.isArray(data?.conditions)) return res.json(data);
      } catch (err: any) {
        console.warn("Gemini symptom error, falling back to Groq / clinical engine:", err?.message || err);
      }
    }

    try {
      const groqData = await groqJsonFallback(symptomSystemInstruction, prompt);
      if (Array.isArray(groqData?.conditions)) return res.json(groqData);
    } catch {
      // Fall through to trained clinical condition-scoring engine
    }

    return res.json(scoreSymptomsLocally(region || "General", formattedSymptoms, severity || 0, duration || "unspecified"));
  });

  return router;
}
