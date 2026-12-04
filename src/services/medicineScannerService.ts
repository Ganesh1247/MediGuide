import Tesseract from "tesseract.js";
import { MedicineDetails } from "../types";
import {
  predictHandwrittenPrescription,
  RxCnnInferenceResult,
} from "./handwrittenRxCnn";

export interface MedicineScanResponse extends MedicineDetails {
  source?: string;
}

export interface SamplePrescription {
  file: string;
  brand: string;
  generic: string;
}

export async function loadSamplePrescriptions(): Promise<SamplePrescription[]> {
  try {
    const resp = await fetch("/samples/rx/manifest.json");
    if (!resp.ok) return [];
    return await resp.json();
  } catch {
    return [];
  }
}

/**
 * Extracts readable drug label text from an image using Tesseract OCR.
 */
export async function extractTextFromMedicineImage(imageDataUrl: string): Promise<string> {
  try {
    const result = await Tesseract.recognize(imageDataUrl, "eng", {
      logger: () => {},
    });
    return (result?.data?.text || "").replace(/\s+/g, " ").trim();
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
): Promise<{
  details: MedicineScanResponse;
  extractedText: string;
  cnnResult: RxCnnInferenceResult | null;
}> {
  const [cnnResult, extractedText] = await Promise.all([
    predictHandwrittenPrescription(imageDataUrl),
    extractTextFromMedicineImage(imageDataUrl),
  ]);

  const predictedBrand = cnnResult?.topPrediction?.brand;
  const predictedConfidence = cnnResult?.topPrediction?.confidence;

  const resp = await fetch("/api/identify-medicine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image: imageDataUrl,
      ocrText: extractedText,
      predictedBrand,
      predictedConfidence,
      language,
    }),
  });
  if (!resp.ok) {
    throw new Error(`Medicine scan failed (${resp.status})`);
  }
  const details = await resp.json();
  return { details, extractedText, cnnResult };
}
