import Tesseract from "tesseract.js";
import { MedicineDetails } from "../types";

export interface MedicineScanResponse extends MedicineDetails {
  source?: string;
}

/**
 * Extracts readable drug label text from an image using Tesseract OCR,
 * then strips noise tokens to keep medication/dosage candidates.
 */
export async function extractTextFromMedicineImage(imageDataUrl: string): Promise<string> {
  try {
    const result = await Tesseract.recognize(imageDataUrl, "eng", {
      logger: () => {},
    });
    const rawText = (result?.data?.text || "").replace(/\s+/g, " ").trim();
    return rawText;
  } catch (err) {
    console.warn("OCR extraction failed:", err);
    return "";
  }
}

export async function identifyMedicineFromQuery(
  text: string,
  language: string
): Promise<MedicineScanResponse> {
  const resp = await fetch("/api/identify-medicine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language }),
  });
  if (!resp.ok) {
    throw new Error(`Medicine lookup failed (${resp.status})`);
  }
  return await resp.json();
}

export async function identifyMedicineFromImage(
  imageDataUrl: string,
  language: string
): Promise<{ details: MedicineScanResponse; extractedText: string }> {
  const extractedText = await extractTextFromMedicineImage(imageDataUrl);
  const resp = await fetch("/api/identify-medicine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image: imageDataUrl,
      ocrText: extractedText,
      language,
    }),
  });
  if (!resp.ok) {
    throw new Error(`Medicine scan failed (${resp.status})`);
  }
  const details = await resp.json();
  return { details, extractedText };
}
