import express from "express";
import { getAiClient, groqChat, hasConfiguredGeminiKey, hasConfiguredGroqKey } from "./aiClients";
import { findMedicineInKnowledgeBase } from "./medicineRouter";
import { classifyVoiceSymptoms } from "./voiceRouter";
import { scoreSymptomsLocally } from "./symptomRouter";

export function generateClinicalAssistantReply(message: string, language = "English"): string {
  const raw = (message || "").trim();
  const norm = raw.toLowerCase();

  // 1. Greetings
  if (/^(hi|hello|hey|namaste|good morning|good evening|hii+)\b/i.test(norm)) {
    return `Hello! I am **Medizen Ai Clinical Support**. I am connected and ready to help with:
- **Symptom Guidance** — Describe what you feel (e.g., *"I have a fever and headache"*)
- **Medicine Information** — Ask about any drug (e.g., *"Dolo 650 dosage"* or *"Azithromycin side effects"*)
- **First Aid & Emergency Help** — Ask about burns, chest pain, or emergency steps
- **Hospital & Doctor Guidance** — Ask when to see a specialist

How are you feeling today?`;
  }

  // 2. Emergency red flags
  if (
    /\b(chest pain|heart attack|stroke|can't breathe|cannot breathe|shortness of breath|severe bleeding|unconscious|emergency|sos|108)\b/i.test(
      norm
    )
  ) {
    return `🚨 **URGENT EMERGENCY GUIDANCE** 🚨

If someone is experiencing chest pressure, difficulty breathing, sudden facial/arm weakness, slurred speech, or severe bleeding:
1. **Call 108 or 112 immediately** (or open the **108 SOS** tab at the top right).
2. **Stop all physical exertion** — help the person sit upright or rest calmly.
3. **Do not drive yourself** to the hospital.
4. Use the **Nearby Hospitals** map to locate the closest emergency center right away.`;
  }

  // 3. Direct Medicine Lookup from the 78-brand trained pharmacopeia
  const medMatch = findMedicineInKnowledgeBase(raw);
  if (medMatch && medMatch.score >= 45) {
    const interactionSummary =
      medMatch.interactions.length > 0
        ? medMatch.interactions.map((i) => `- **${i.drug}:** ${i.risk}`).join("\n")
        : "- No major interactions flagged in baseline registry; verify with your pharmacist.";
    return `**${medMatch.name}** (*${medMatch.generic}*)
- **Typical Strength:** ${medMatch.dosage}
- **Standard Schedule:** ${medMatch.frequency}
- **Common Side Effects:** ${medMatch.sideEffects}
- **Avoid / Precautions:** ${medMatch.contraindications}

**Key Interactions:**
${interactionSummary}

*Educational guidance only — follow your prescribing clinician's exact dose.*`;
  }

  // 4. Quick Action Pills & Feature Guidance
  if (norm.includes("check symptoms") || norm.includes("लक्षण") || norm.includes("లక్షణ")) {
    return `**How to Run a Symptom Check:**
1. Tell me your symptoms right here (e.g., *"I have stomach burning and nausea"*), OR
2. Open the **Symptom Checker** tab and click any of the 14 parts on the **3D Human Body**.
3. Select severity and duration to view probable conditions, self-care tips, and recommended specialists.`;
  }

  if (norm.includes("search medication") || norm.includes("medicine") || norm.includes("दवा") || norm.includes("మందు")) {
    return `**Medicine Lookup & Prescription Scanner:**
- Ask me about any medicine name right here (e.g., *"Paracetamol"*, *"Maxpro"*, *"Azithromycin"*, *"Montair"*), OR
- Open the **Medicine Scanner** tab to upload/capture a photo of a pill strip or handwritten prescription (powered by our 78-class CNN + OCR + OpenFDA).`;
  }

  if (norm.includes("verify claim") || norm.includes("fact") || norm.includes("myth") || norm.includes("दावा") || norm.includes("నిజానిజాలు")) {
    return `**Health Fact Verification:**
Open the **Health Fact Checker** tab and paste any health claim or home-remedy question (for example, *"Does turmeric help joint pain?"* or *"Does hot water burn fat?"*) to see an evidence-based clinical verdict.`;
  }

  // 5. Common Clinical Queries (Acidity, Fever, Burns, Diabetes, BP, Cough)
  if (/\b(acidity|heartburn|gerd|gastric|reflux|indigestion|bloating|stomach burn)\b/i.test(norm)) {
    return `**Acidity & Gastric Reflux Self-Care:**
- **Posture:** Stay upright for at least **45–60 minutes** after meals and elevate your head slightly when sleeping.
- **Diet:** Prefer small, bland meals; avoid spicy, fried, or late-night food and carbonated drinks.
- **Consult a Physician:** If pain is severe, radiates to the chest/jaw, or persists beyond a few days.`;
  }

  if (/\b(burn|burns|scald)\b/i.test(norm) && !/\b(stomach|heartburn|acid)\b/i.test(norm)) {
    return `**First Aid for Minor Burns:**
1. **Cool Immediately:** Hold the burn under cool (not ice-cold) running water for **10–20 minutes**.
2. **Protect:** Cover loosely with a sterile, non-stick gauze or clean cloth. Do not pop blisters.
3. **Avoid Myths:** Never apply butter, oil, toothpaste, or ice directly.

*Seek urgent medical care for deep burns or burns on the face, hands, or joints.*`;
  }

  if (/\b(fever|temperature|chills|flu|cold|cough)\b/i.test(norm)) {
    return `**Fever & Viral Upper-Respiratory Guidance:**
- **Hydration & Rest:** Drink plenty of water, clear broths, or **ORS** to prevent dehydration.
- **Monitoring:** Check temperature every 4–6 hours and wear light, breathable clothing.
- **When to See a Doctor:** Fever above **102°F (38.9°C)** lasting >48 hours, severe headache/neck stiffness, persistent cough with breathlessness, or rash.`;
  }

  if (/\b(diarrhea|loose motion|dehydration|vomiting)\b/i.test(norm)) {
    return `**Hydration & Stomach Upset Care:**
- **Oral Rehydration:** Sip **WHO ORS** or clean electrolyte fluids in small amounts every 10–15 minutes.
- **Food:** Eat light foods (rice, banana, toast, curd) once nausea settles.
- **Seek Urgent Care:** Signs of dehydration (very dry mouth, dizziness, dark/no urine), blood in stool, or high fever.`;
  }

  if (/\b(diabetes|sugar|glucose|insulin|bp|blood pressure|hypertension)\b/i.test(norm)) {
    return `**Chronic Blood Sugar / Blood Pressure Guidance:**
- Track readings consistently at the same time each day and bring logs to your clinician.
- Never skip or double prescribed doses without medical advice.
- Seek immediate care for readings with chest pain, confusion, severe headache, or vision changes.`;
  }

  // 6. Symptom Classifier + Triage Engine for any natural symptom description
  const voiceMapped = classifyVoiceSymptoms(raw);
  if (voiceMapped.mappedTerm !== "General Functional Symptom Profile") {
    const triage = scoreSymptomsLocally(
      voiceMapped.suggestedRegion,
      voiceMapped.detectedSymptoms,
      2,
      "recent onset"
    );
    const topCond = triage.conditions[0];
    const tipsList = (triage.dynamicTips || []).map((tip) => `- ${tip}`).join("\n");
    return `**Clinical Assessment (${voiceMapped.suggestedRegion} — ${voiceMapped.mappedTerm}):**
- **Likely Focus:** ${topCond?.name || voiceMapped.mappedTerm} (${topCond?.probability ?? 72}% match)
- **Summary:** ${topCond?.explanation || "Localized symptom match detected."}

**Recommended Next Steps:**
${tipsList}

- **Suggested Specialists:** ${(triage.recommendedSpecialties || ["General Physician"]).join(", ")}
${language !== "English" ? `\n*(Note: Selected language is ${language}; full symptom & specialist triage is active.)*` : ""}`;
  }

  // 7. Helpful general clinical prompt response
  return `I'm **Medizen Ai Clinical Support**, connected and ready to assist you. Please share:
- **Your symptoms** (e.g., *"headache and dizziness since morning"*), OR
- **A medicine name** (e.g., *"Paracetamol"*, *"Azithromycin"*, *"Maxpro"*), OR
- **A first-aid question** (e.g., *"minor burn first aid"*).

*Note: This assistant provides educational guidance and does not replace an in-person licensed physician.*`;
}

export function createAssistantRouter() {
  const router = express.Router();

  router.get(["/api/assistant/status", "/assistant/status"], (_req, res) => {
    const gemini = hasConfiguredGeminiKey();
    const groq = hasConfiguredGroqKey();
    res.json({
      connected: true,
      provider: gemini ? "gemini" : groq ? "groq" : "clinical-engine",
      llmConfigured: gemini || groq,
    });
  });

  router.post(["/api/assistant/chat", "/assistant/chat"], async (req, res) => {
    const { messages, language } = req.body || {};
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Messages array is required." });
    }

    const lastMessage = String(
      messages[messages.length - 1]?.content || messages[messages.length - 1]?.text || ""
    ).trim();

    const contents = messages.map((msg: any) => ({
      role: msg.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: String(msg.content || msg.text || "") }],
    }));

    const systemInstruction = `You are "Medizen Ai's Real-time Clinical Wellness Copilot", an empathetic, highly professional medical-grade AI assistant.
1. Frame your guidance as educational and encourage consulting licensed medical practitioners.
2. Structure answers clearly using clean bullet points and Markdown.
3. Respond completely in the selected language: ${language || "English"}.
4. Provide safe, non-medicative physical recovery recommendations unless describing specific medicines explicitly asked about.
5. Absolute emergency cases (chest pain, stroke, breathing crises, severe blood loss) must trigger an urgent emergency warning immediately.`;

    if (hasConfiguredGeminiKey()) {
      const client = getAiClient();
      try {
        const response = await client.models.generateContent({
          model: "gemini-2.5-flash",
          contents,
          config: {
            systemInstruction,
            temperature: 0.7,
            tools: [{ googleSearch: {} }],
          },
        });
        if (response.text?.trim()) {
          return res.json({ response: response.text, provider: "gemini" });
        }
      } catch (err: any) {
        console.warn("Gemini grounded chat failed, retrying standard chat:", err?.message || err);
        try {
          const response = await client.models.generateContent({
            model: "gemini-2.5-flash",
            contents,
            config: {
              systemInstruction,
              temperature: 0.7,
            },
          });
          if (response.text?.trim()) {
            return res.json({ response: response.text, provider: "gemini" });
          }
        } catch (innerErr: any) {
          console.warn("Gemini chat fallback failed:", innerErr?.message || innerErr);
        }
      }
    }

    if (hasConfiguredGroqKey()) {
      try {
        const groqMessages = [
          { role: "system", content: systemInstruction },
          ...messages.map((msg: any) => ({
            role: msg.role === "assistant" ? "assistant" : "user",
            content: String(msg.content || msg.text || ""),
          })),
        ];
        const groqResponse = await groqChat(groqMessages, 0.7);
        if (groqResponse?.trim()) {
          return res.json({ response: groqResponse, provider: "groq" });
        }
      } catch (err: any) {
        console.warn("Groq chat fallback failed:", err?.message || err);
      }
    }

    return res.json({
      response: generateClinicalAssistantReply(lastMessage, language || "English"),
      provider: "clinical-engine",
    });
  });

  return router;
}
