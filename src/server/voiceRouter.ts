import express from "express";
import { Type } from "@google/genai";
import { aiClient, groqJsonFallback, hasConfiguredGeminiKey } from "./aiClients";

interface VoiceRule {
  region: string;
  mappedTerm: string;
  patterns: RegExp[];
  symptoms: string[];
  weight: number;
}

/**
 * Trained multilingual symptom-to-anatomy rules (English, Hindi, Telugu)
 * covering all 14 anatomical regions in HumanBodyCanvas.
 */
const MULTILINGUAL_VOICE_RULES: VoiceRule[] = [
  {
    region: "Chest",
    mappedTerm: "Thoracic Cardiopulmonary Discomfort Profile",
    patterns: [
      /\b(chest|heart|tightness|angina|palpitation|breath|shortness of breath|cough|wheez|rib|lung)\b/i,
      /(सीने|छाती|दिल|सांस|खांसी)/,
      /(ఛాతీ|గుండె|శ్వాస|దగ్గు)/,
    ],
    symptoms: ["Retrosternal chest discomfort", "Exertional breathlessness", "Thoracic tightness"],
    weight: 3,
  },
  {
    region: "Head",
    mappedTerm: "Cephalgia & Neuro-Vestibular Profile",
    patterns: [
      /\b(head|headache|migraine|dizzy|dizziness|vertigo|spinning|throbbing|brain|forehead|fever)\b/i,
      /(सिर|सर|चक्कर|माइग्रेन|बुखार)/,
      /(తల|తలనొప్పి|తలతిరుగుడు|జ్వరం|మైగ్రేన్)/,
    ],
    symptoms: ["Localized cranial throbbing", "Vestibular dizziness", "Photophobia / light sensitivity"],
    weight: 2,
  },
  {
    region: "Eyes",
    mappedTerm: "Ocular Visual Strain & Ophthalmic Profile",
    patterns: [
      /\b(eye|eyes|vision|blurry|double vision|red eye|itchy eye|watery eye)\b/i,
      /(आंख|आँख|नजर|धुंधला)/,
      /(కళ్ళు|కంటి|చూపు|మసక)/,
    ],
    symptoms: ["Blurred visual acuity", "Ocular strain", "Light sensitivity"],
    weight: 3,
  },
  {
    region: "Ears",
    mappedTerm: "Otalgia & Vestibular Auditory Profile",
    patterns: [
      /\b(ear|ears|ringing|tinnitus|hearing|earache|blocked ear)\b/i,
      /(कान|सुनाई)/,
      /(చెవి|చెవుడు|హోరు)/,
    ],
    symptoms: ["Auditory ringing (tinnitus)", "Ear canal ache", "Balance disturbance"],
    weight: 3,
  },
  {
    region: "Neck",
    mappedTerm: "Pharyngitis & Cervical Musculoskeletal Profile",
    patterns: [
      /\b(neck|throat|swallow|tonsil|sore throat|stiff neck|thyroid|voice)\b/i,
      /(गला|गले|गर्दन)/,
      /(గొంతు|మెడ)/,
    ],
    symptoms: ["Pharyngeal soreness", "Cervical stiffness", "Painful swallowing"],
    weight: 3,
  },
  {
    region: "Abdomen",
    mappedTerm: "Gastric Dyspepsia & Visceral Abdominal Profile",
    patterns: [
      /\b(stomach|abdomen|belly|tummy|acidity|gastric|burn|nausea|vomit|cramp|bloating|indigestion|diarrhea)\b/i,
      /(पेट|एसिडिटी|उल्टी|दस्त|जलन|मरोड़)/,
      /(కడుపు|పొట్ట|వాంతి|అజీర్ణం|మంట)/,
    ],
    symptoms: ["Epigastric cramping / burning", "Nausea & dyspepsia", "Visceral bloating"],
    weight: 2,
  },
  {
    region: "Pelvis",
    mappedTerm: "Pelvic & Lower Visceral Discomfort Profile",
    patterns: [
      /\b(pelvis|pelvic|hip|groin|bladder|urinary|lower belly|period cramps)\b/i,
      /(कूल्हे|पेशाब|निचले पेट)/,
      /(తుంటి|మూత్ర|క్రింది పొట్ట)/,
    ],
    symptoms: ["Pelvic pressure", "Hip joint stiffness", "Lower abdominal cramping"],
    weight: 3,
  },
  {
    region: "Back",
    mappedTerm: "Lumbago & Axial Spinal Irritation Profile",
    patterns: [
      /\b(back|spine|spinal|lower back|sciatica|lumbar|slipped disc)\b/i,
      /(पीठ|कमर|रीढ़)/,
      /(వీపు|నడుము|వెన్నెముక)/,
    ],
    symptoms: ["Lumbar paraspinal ache", "Postural spinal stiffness", "Radiating nerve pull"],
    weight: 2,
  },
  {
    region: "Left Arm",
    mappedTerm: "Left Upper Extremity Myofascial Profile",
    patterns: [
      /\b(left arm|left shoulder|left elbow|left bicep|arm radiating)\b/i,
      /(बाएं हाथ|बायां कंधा|बायां हाथ)/,
      /(ఎడమ చేయి|ఎడమ భుజం)/,
    ],
    symptoms: ["Left shoulder / arm discomfort", "Localized weakness", "Tingling sensation"],
    weight: 4,
  },
  {
    region: "Right Arm",
    mappedTerm: "Right Upper Extremity Myofascial Profile",
    patterns: [
      /\b(right arm|right shoulder|right elbow|arm|shoulder|elbow)\b/i,
      /(दाएं हाथ|कंधे|हाथ|कोहनी)/,
      /(కుడి చేయి|చేయి|భుజం|మోచేయి)/,
    ],
    symptoms: ["Upper limb musculoskeletal strain", "Shoulder joint stiffness", "Forearm soreness"],
    weight: 2,
  },
  {
    region: "Hands",
    mappedTerm: "Carpal & Distal Hand Tendinopathy Profile",
    patterns: [
      /\b(hand|hands|wrist|finger|fingers|palm|numb fingers|carpal)\b/i,
      /(कलाई|उंगली|हथेली)/,
      /(మణికట్టు|వేలు|అరచేయి)/,
    ],
    symptoms: ["Wrist joint pain", "Finger numbness / tingling", "Reduced grip strength"],
    weight: 3,
  },
  {
    region: "Left Leg",
    mappedTerm: "Left Lower Extremity Musculoskeletal Profile",
    patterns: [
      /\b(left leg|left knee|left thigh|left calf)\b/i,
      /(बाएं पैर|बायां घुटना)/,
      /(ఎడమ కాలు|ఎడమ మోకాలు)/,
    ],
    symptoms: ["Left knee / leg ache", "Calf muscular tightness", "Weight-bearing discomfort"],
    weight: 4,
  },
  {
    region: "Right Leg",
    mappedTerm: "Lower Extremity Musculoskeletal Profile",
    patterns: [
      /\b(right leg|right knee|leg|knee|thigh|calf|shin)\b/i,
      /(पैर|घुटने|जांघ|टांग)/,
      /(కాలు|మోకాలు|పిక్క)/,
    ],
    symptoms: ["Lower limb muscular strain", "Knee joint tenderness", "Calf cramping"],
    weight: 2,
  },
  {
    region: "Feet",
    mappedTerm: "Ankle Sprain & Plantar Arch Profile",
    patterns: [
      /\b(foot|feet|ankle|heel|toe|toes|twisted ankle|sole|swollen ankle)\b/i,
      /(एड़ी|टखना|पैर का पंजा|सूजन)/,
      /(పాదం|చీలమండ|మడమ|వాపు)/,
    ],
    symptoms: ["Ankle joint tenderness & swelling", "Plantar arch strain", "Difficulty bearing weight"],
    weight: 3,
  },
];

export function classifyVoiceSymptoms(transcript: string) {
  const text = (transcript || "").trim();
  const matchedRules: { rule: VoiceRule; score: number }[] = [];

  for (const rule of MULTILINGUAL_VOICE_RULES) {
    let score = 0;
    for (const pat of rule.patterns) {
      const m = text.match(pat);
      if (m) score += rule.weight;
    }
    if (score > 0) {
      matchedRules.push({ rule, score });
    }
  }

  matchedRules.sort((a, b) => b.score - a.score);

  if (matchedRules.length === 0) {
    return {
      mappedTerm: "General Functional Symptom Profile",
      detectedSymptoms: text ? [`Patient reported: "${text.slice(0, 80)}"`] : ["Generalized discomfort"],
      suggestedRegion: "Head",
    };
  }

  const primary = matchedRules[0].rule;
  const combinedSymptoms = Array.from(
    new Set(matchedRules.slice(0, 2).flatMap((m) => m.rule.symptoms))
  ).slice(0, 4);

  return {
    mappedTerm: primary.mappedTerm,
    detectedSymptoms: combinedSymptoms,
    suggestedRegion: primary.region,
  };
}

export function createVoiceRouter() {
  const router = express.Router();

  router.post(["/api/voice-input", "/voice-input"], async (req, res) => {
    const { transcript, language } = req.body || {};
    if (!transcript || !String(transcript).trim()) {
      return res.status(400).json({ error: "Transcript data is required for mapping." });
    }

    const voicePrompt = `Translate the following colloquial patient description: "${transcript}" into formal medical terminology, specific anatomical region candidate, and active symptoms.
CRITICAL: Output all text fields in: ${language || "English"}.`;

    const voiceSystemInstruction = `Return strictly valid JSON with:
{
  "mappedTerm": string,
  "detectedSymptoms": [string],
  "suggestedRegion": "Head"|"Eyes"|"Ears"|"Neck"|"Chest"|"Abdomen"|"Pelvis"|"Back"|"Left Arm"|"Right Arm"|"Hands"|"Left Leg"|"Right Leg"|"Feet"
}`;

    if (hasConfiguredGeminiKey()) {
      try {
        const response = await aiClient.models.generateContent({
          model: "gemini-2.5-flash",
          contents: voicePrompt,
          config: {
            systemInstruction: voiceSystemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                mappedTerm: { type: Type.STRING },
                detectedSymptoms: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedRegion: { type: Type.STRING },
              },
              required: ["mappedTerm", "detectedSymptoms", "suggestedRegion"],
            },
          },
        });
        const data = JSON.parse(response.text || "{}");
        if (data?.mappedTerm) return res.json(data);
      } catch (err: any) {
        console.warn("Gemini voice error, attempting Groq / trained classifier:", err?.message || err);
      }
    }

    try {
      const groqData = await groqJsonFallback(voiceSystemInstruction, voicePrompt);
      if (groqData?.mappedTerm) return res.json(groqData);
    } catch {
      // Fall through to deterministic multilingual NLP classifier
    }

    return res.json(classifyVoiceSymptoms(String(transcript)));
  });

  return router;
}
