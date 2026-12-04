import express from "express";
import path from "path";
import os from "os";
import fs from "fs";
import dotenv from "dotenv";
import { translations } from "./src/data/translations";
import { aiClient, groqChat, groqJsonFallback, hasConfiguredGeminiKey } from "./src/server/aiClients";
import { createMapsRouter } from "./src/server/mapsRouter";
import { createMedicineRouter } from "./src/server/medicineRouter";
import { createVoiceRouter } from "./src/server/voiceRouter";
import { createSymptomRouter } from "./src/server/symptomRouter";

const envPath = fs.existsSync(path.resolve(process.cwd(), ".env.local"))
  ? path.resolve(process.cwd(), ".env.local")
  : fs.existsSync(path.resolve(process.cwd(), "env.local"))
  ? path.resolve(process.cwd(), "env.local")
  : path.resolve(process.cwd(), ".env");
dotenv.config({ path: envPath });
console.log(`[Medizen Ai] Loaded environment file: ${envPath}`);

const app = express();
app.use(express.json({ limit: "15mb" }));

const apiRoute = (p: string) => [`/api${p}`, p];

const DEFAULT_PORT = Number(process.env.PORT) || 8080;
const MAX_PORT_RETRIES = 10;

// Mount modular feature routers (Maps, Medicine Scanner, Voice Checker, Symptom Checker)
app.use(createMapsRouter());
app.use(createMedicineRouter());
app.use(createVoiceRouter());
app.use(createSymptomRouter());

function getFactCheckFallback(claim: string) {
  const norm = claim.toLowerCase();
  let verdict = "Inconclusive";
  let explanation =
    "A reliable, specific conclusion is not available from the local health reference summary. Consult a licensed healthcare professional for a definitive assessment.";
  let evidenceSource = "General medical reference guidance";
  const safetyAdvisory =
    "This information is for educational purposes only. Consult a qualified medical professional for personalized medical advice.";

  if (norm.includes("carrot") || norm.includes("night vision") || norm.includes("eye")) {
    verdict = "Partially True";
    explanation =
      "Carrots supply beta-carotene, a precursor to vitamin A, which supports normal visual pigment formation and eye health. However, there is no evidence that eating carrots alone grants enhanced night vision beyond normal healthy levels.";
    evidenceSource = "NIH and vision health clinical literature";
  } else if (norm.includes("turmeric") || norm.includes("curcumin") || norm.includes("arthritis") || norm.includes("joint")) {
    verdict = "True";
    explanation =
      "Curcumin, the active component of turmeric, has documented anti-inflammatory effects and has shown benefit as a supportive treatment for mild joint discomfort. It should be used alongside, not as a replacement for, standard medical care.";
    evidenceSource = "Published curcumin trials and clinical reviews";
  } else if (norm.includes("hot water") || norm.includes("metabolism") || norm.includes("fat")) {
    verdict = "False";
    explanation =
      "Drinking hot water does not directly burn body fat or increase long-term metabolic fat loss. It may be soothing, but metabolic rate is governed by broader dietary and hormonal factors.";
    evidenceSource = "Thermogenesis and nutrition science references";
  } else if (norm.includes("cold shower") || norm.includes("immunity") || norm.includes("blood cell")) {
    verdict = "Partially True";
    explanation =
      "Cold-water exposure can produce temporary changes in circulation and stress hormones. There is not enough evidence to conclude that it reliably boosts long-term immunity or prevents infection.";
    evidenceSource = "Cold exposure and immune response studies";
  }

  return { claim, verdict, explanation, evidenceSource, safetyAdvisory };
}

app.get(apiRoute("/health"), (_req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

app.post(apiRoute("/fact-check"), async (req, res) => {
  const { claim, language } = req.body;
  if (!claim) {
    return res.status(400).json({ error: "Medical claim or assertion text is required." });
  }

  const factPrompt = `Fact-check this medical claim, myth, or question thoroughly: "${claim}". 
Provide a clear, clinical, objective scientific breakdown. 
Target response language: ${language || "English"}.`;

  const factSystemInstruction = `You are a professional medical fact-checker. You verify health claims against scientific evidence.
CRITICAL: You must output the response in JSON format strictly following this schema:
{
  "claim": "The original claim being checked",
  "verdict": "One of: True, False, Partially True, or Misleading",
  "explanation": "A detailed scientific explanation (Markdown supported)",
  "evidenceSource": "Brief description of the primary scientific evidence used",
  "safetyAdvisory": "A clinical safety note for the patient"
}
Translate all fields into the requested language: ${language || "English"}.`;

  try {
    if (!hasConfiguredGeminiKey()) {
      return res.json(getFactCheckFallback(claim));
    }

    const response = await aiClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: factPrompt,
      config: {
        systemInstruction: factSystemInstruction,
        responseMimeType: "application/json",
        tools: [{ googleSearch: {} }],
      },
    });

    const data = JSON.parse(response.text || "{}");
    res.json(data);
  } catch (error: any) {
    console.warn("Gemini Error in factcheck analysis, attempting Groq fallback:", error.message || error);
    try {
      const groqData = await groqJsonFallback(factSystemInstruction, factPrompt);
      return res.json(groqData);
    } catch {
      return res.json(getFactCheckFallback(claim));
    }
  }
});

app.post(apiRoute("/translate"), (req, res) => {
  const { lang } = req.body;
  if (!lang || !translations[lang]) {
    return res.status(400).json({ error: "Unsupported language" });
  }
  res.json({ translations: translations[lang] });
});

function getAssistantChatFallback(message: string) {
  const norm = message.toLowerCase();
  let text = "";

  if (norm.includes("burn") || norm.includes("scal")) {
    text = `**First Aid for Minor Burns:**
1. **Cooling:** Flush the burn area under cool running water for at least 10 to 20 minutes immediately to stop the thermal damage.
2. **Protection:** Cover with a clean, sterile, non-sticky gauze or cloth. Do not pop any fluid-filled blisters.
3. **Avoid Myths:** Avoid applying household ingredients like toothpaste, butter, oils, or ice directly, as these can trap heat or introduce bacterial contaminants.

*Note: For deep blistering, charring, or burns on the face, hands, or joints, consult an emergency specialist immediately.*`;
  } else if (norm.includes("paracetamol") || norm.includes("crocin") || norm.includes("acetaminophen")) {
    text = `**Acetaminophen / Paracetamol (e.g., Crocin):**
- **Indication:** A common over-the-counter analgesic and antipyretic used to relieve mild-to-moderate pain and reduce high fevers.
- **Safety Threshold:** Maximum daily allowance for a standard adult is 4,000 mg (4 grams). Exceeding this poses severe risk of hepatic injury.
- **Contraindications:** Chronic heavy alcohol ingestion or underlying clinical liver disease.`;
  } else if (norm.includes("cdsco") || norm.includes("compliance")) {
    text = `**CDSCO Regulatory Standing:**
The Central Drugs Standard Control Organisation (CDSCO) is India's national regulatory authority for pharmaceuticals, clinical trials, and medical device standards.

All diagnostic guidance, medication descriptions, and clinical workflows inside Medizen Ai align with standard clinical safety guidelines.`;
  } else if (norm.includes("stroke") || norm.includes("heart") || norm.includes("pain") || norm.includes("breath")) {
    text = `🚨 **HIGH ALARM SYMPTOM DETECTED** 🚨

Chest pain, tightness radiating to the arm, severe breathlessness, or sudden asymmetrical numbness are high-alert symptoms.

**Emergency Action Protocol:**
1. Stop all physical movements immediately.
2. Alert someone nearby.
3. Call 108 or 112 immediately. Do not attempt to drive yourself to an emergency facility.`;
  } else {
    text = `Thank you for reaching out to Medizen Ai Clinical Support.

Here are standard clinical wellness pillars:
- **Hydration:** Drink adequate clean water daily to support renal and cellular function.
- **Sleep Quality:** Maintain 7–8 hours of regular sleep for neural and metabolic recovery.
- **Active Motion:** Regular moderate physical activity supports cardiovascular health.

Ask about any symptom, medication, or first-aid topic to explore further.`;
  }

  return { response: text };
}

app.post(apiRoute("/assistant/chat"), async (req, res) => {
  const { messages, language } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: "Messages array is required." });
  }

  const contents = messages.map((msg) => ({
    role: msg.role === "assistant" ? ("model" as const) : ("user" as const),
    parts: [{ text: msg.content || msg.text || "" }],
  }));

  const systemInstruction = `You are "Medizen Ai's Real-time Clinical Wellness Copilot", an empathetic, highly professional medical-grade AI assistant.
1. Frame your guidance as educational and encourage consulting licensed medical practitioners.
2. Structure answers clearly using clean bullet points and Markdown.
3. Respond completely in the selected language: ${language || "English"}.
4. Provide safe, non-medicative physical recovery recommendations unless describing specific medicines explicitly asked about.
5. Absolute emergency cases (chest pain, stroke, breathing crises, severe blood loss) must trigger an urgent emergency warning immediately.`;

  try {
    if (!hasConfiguredGeminiKey()) {
      throw new Error("Gemini key not configured");
    }
    const response = await aiClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction,
        temperature: 0.7,
        tools: [{ googleSearch: {} }],
      },
    });

    res.json({ response: response.text || "" });
  } catch (error: any) {
    console.warn("Gemini Error in assistant chat, attempting Groq fallback:", error.message || error);
    try {
      const groqMessages = [
        { role: "system", content: systemInstruction },
        ...messages.map((msg: any) => ({
          role: msg.role === "assistant" ? "assistant" : "user",
          content: msg.content || msg.text || "",
        })),
      ];
      const groqResponse = await groqChat(groqMessages, 0.7);
      return res.json({ response: groqResponse || "" });
    } catch {
      const lastMessage = req.body.messages?.[req.body.messages.length - 1]?.content || "";
      return res.json(getAssistantChatFallback(lastMessage));
    }
  }
});

// Serve frontend build / Vite Dev Middleware configuration
async function startApp() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  await startListening(DEFAULT_PORT);
}

async function startListening(startPort: number, retries = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    const port = startPort + retries;
    const server = app.listen(port, "0.0.0.0", () => {
      const localUrl = `http://localhost:${port}`;
      const networkInterfaces = os.networkInterfaces();
      const networkUrls = Object.values(networkInterfaces)
        .flatMap((records) => records || [])
        .filter((record) => record?.family === "IPv4" && !record.internal)
        .map((record) => `http://${record.address}:${port}`);

      console.log(`\n[Medizen Ai Backend] Full-stack application configured on port ${port}`);
      console.log(`Local:   ${localUrl}`);
      if (networkUrls.length > 0) {
        console.log(`Phone:   ${networkUrls[0]}`);
      }
      console.log(`\nOpen the app in your browser or on a network phone using the above URL.\n`);
      resolve();
    });

    server.on("error", async (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE" && retries < MAX_PORT_RETRIES) {
        console.warn(`Port ${port} is already in use. Trying port ${port + 1}...`);
        await startListening(startPort, retries + 1);
        resolve();
      } else {
        reject(err);
      }
    });
  });
}

export default app;

if (process.env.VERCEL !== "1") {
  startApp().catch((err) => {
    console.error("Server startup failure:", err);
  });
}
