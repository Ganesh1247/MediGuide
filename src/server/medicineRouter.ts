import express from "express";
import { Type } from "@google/genai";
import { aiClient, fetchWithTimeout, groqJsonFallback, hasConfiguredGeminiKey } from "./aiClients";

export interface MedicineRecord {
  name: string;
  generic: string;
  aliases: string[];
  verified: boolean;
  dosage: string;
  frequency: string;
  sideEffects: string;
  contraindications: string;
  interactions: { drug: string; risk: string }[];
  source?: string;
}

const MEDICINE_KB: MedicineRecord[] = [
  {
    name: "Paracetamol (Crocin / Dolo 650 / Aceta / Napa)",
    generic: "Acetaminophen / Paracetamol",
    aliases: [
      "paracetamol", "acetaminophen", "crocin", "dolo", "dolo 650", "calpol", "pacimol", "tylenol", "pyrigesic",
      "ace", "aceta", "napa", "napa extend", "renova", "tamen",
    ],
    verified: true,
    dosage: "500 mg – 650 mg tablet",
    frequency: "Every 6 hours as needed; max 4,000 mg/day",
    sideEffects: "Generally well tolerated at therapeutic doses. Rare skin rash, mild gastric discomfort, or elevated liver enzymes with overdose.",
    contraindications: "Severe active liver disease, acute hepatic failure, or chronic heavy alcohol use.",
    interactions: [
      { drug: "Warfarin (Anticoagulant)", risk: "High sustained doses may raise INR and bleeding risk." },
      { drug: "Isoniazid / Alcohol", risk: "Increases risk of hepatotoxicity." },
    ],
  },
  {
    name: "Augmentin 625 Duo",
    generic: "Amoxicillin 500 mg + Clavulanic Acid 125 mg",
    aliases: ["augmentin", "amoxicillin", "clavulanate", "clavulanic", "moxikind", "clavam", "amoxyclav"],
    verified: true,
    dosage: "625 mg film-coated tablet",
    frequency: "Twice daily after meals; complete full prescribed course",
    sideEffects: "Loose stools, nausea, mild abdominal cramps, candidiasis, or allergic skin rash.",
    contraindications: "Known penicillin or beta-lactam allergy (anaphylaxis risk); history of amoxicillin-associated cholestatic jaundice.",
    interactions: [
      { drug: "Methotrexate", risk: "Reduced renal clearance may elevate methotrexate toxicity." },
      { drug: "Warfarin", risk: "May alter gut flora and prolong prothrombin time." },
    ],
  },
  {
    name: "Azithromycin (Azithral / Azithrocin / Rozith)",
    generic: "Azithromycin Dihydrate",
    aliases: ["azithromycin", "azithral", "azee", "zithromax", "azimax", "az", "azithrocin", "azyth", "romycin", "rozith", "tridosil", "zithrin"],
    verified: true,
    dosage: "500 mg / 250 mg tablet",
    frequency: "Once daily for 3–5 days as prescribed",
    sideEffects: "Abdominal cramping, loose stools, nausea, headache, or transient QT prolongation.",
    contraindications: "Known macrolide hypersensitivity; history of cholestatic jaundice from prior azithromycin use; severe QT prolongation.",
    interactions: [
      { drug: "Amiodarone / Sotalol", risk: "Additive risk of QT prolongation and arrhythmias." },
      { drug: "Antacids (Aluminum/Magnesium)", risk: "May lower peak absorption if taken simultaneously." },
    ],
  },
  {
    name: "Ibuprofen (Brufen / Advil)",
    generic: "Ibuprofen (NSAID)",
    aliases: ["ibuprofen", "brufen", "advil", "motrin", "combiflam", "ibugesic"],
    verified: true,
    dosage: "400 mg tablet",
    frequency: "Every 6–8 hours after food; do not exceed 1,200 mg OTC daily",
    sideEffects: "Heartburn, gastric irritation, nausea, dizziness, or fluid retention.",
    contraindications: "Active peptic ulcer/GI bleed, severe renal impairment, third-trimester pregnancy, or NSAID-induced asthma.",
    interactions: [
      { drug: "Aspirin / Warfarin", risk: "Increases gastrointestinal and systemic bleeding risk." },
      { drug: "ACE Inhibitors / Diuretics", risk: "May blunt blood-pressure lowering and stress renal perfusion." },
    ],
  },
  {
    name: "Aspirin (Ecosprin / Disprin)",
    generic: "Acetylsalicylic Acid",
    aliases: ["aspirin", "ecosprin", "disprin", "acetylsalicylic", "loprin"],
    verified: true,
    dosage: "75 mg / 150 mg (antiplatelet) or 325 mg",
    frequency: "Once daily after food (cardioprotective dose) as directed",
    sideEffects: "Gastric acidity, easy bruising, tinnitus at high doses, or GI bleeding.",
    contraindications: "Active peptic ulcer, bleeding disorders, children/teens with viral fever (Reye's syndrome risk), severe aspirin asthma.",
    interactions: [
      { drug: "Clopidogrel / Warfarin", risk: "Markedly increases bleeding risk unless dual therapy is prescribed." },
      { drug: "Ibuprofen", risk: "May interfere with aspirin's antiplatelet effect if taken together." },
    ],
  },
  {
    name: "Glycomet (Metformin)",
    generic: "Metformin Hydrochloride",
    aliases: ["glycomet", "metformin", "glucophage", "glyciphage", "obimet"],
    verified: true,
    dosage: "500 mg / 850 mg sustained-release",
    frequency: "Once or twice daily with meals",
    sideEffects: "Metallic taste, mild bloating, soft stools, or vitamin B12 reduction on long-term use.",
    contraindications: "Severe renal impairment (eGFR < 30 mL/min/1.73m²), acute metabolic/lactic acidosis, or severe dehydration.",
    interactions: [
      { drug: "Iodinated Contrast Media", risk: "Hold temporarily per clinician advice around contrast scans to prevent lactic acidosis." },
      { drug: "Heavy Alcohol", risk: "Potentiates lactic acidosis risk." },
    ],
  },
  {
    name: "Amlopin 5 (Amlodipine)",
    generic: "Amlodipine Besylate",
    aliases: ["amlopin", "amlodipine", "amlong", "stamlo", "norvasc", "amlovas"],
    verified: true,
    dosage: "5 mg calcium-channel blocker",
    frequency: "Once daily at the same time each day",
    sideEffects: "Ankle swelling (peripheral edema), facial flushing, mild headache, or fatigue.",
    contraindications: "Severe hypotension, cardiogenic shock, or severe aortic stenosis.",
    interactions: [
      { drug: "Simvastatin (>20 mg)", risk: "Increases simvastatin exposure and muscle myopathy risk." },
      { drug: "Sildenafil / Nitrates", risk: "Additive blood-pressure drop may cause dizziness." },
    ],
  },
  {
    name: "Pantoprazole (Pan 40 / Pan-D)",
    generic: "Pantoprazole Sodium",
    aliases: ["pantoprazole", "pan 40", "pan-d", "pantocid", "pantop", "protonix"],
    verified: true,
    dosage: "40 mg gastro-resistant tablet",
    frequency: "Once daily 30–45 minutes before breakfast",
    sideEffects: "Headache, mild diarrhea, flatulence, or hypomagnesemia with prolonged therapy.",
    contraindications: "Hypersensitivity to substituted benzimidazoles (PPIs).",
    interactions: [
      { drug: "Rilpivirine / Atazanavir", risk: "Gastric pH elevation impairs absorption of certain antivirals." },
      { drug: "Methotrexate", risk: "High-dose methotrexate clearance may be delayed." },
    ],
  },
  {
    name: "Omeprazole (Omez / Prilosec)",
    generic: "Omeprazole",
    aliases: ["omeprazole", "omez", "prilosec", "ocid", "lomac"],
    verified: true,
    dosage: "20 mg delayed-release capsule",
    frequency: "Once daily before morning meal",
    sideEffects: "Abdominal gas, nausea, headache, or mild constipation.",
    contraindications: "Known PPI allergy; co-administration with rilpivirine.",
    interactions: [
      { drug: "Clopidogrel", risk: "CYP2C19 inhibition can reduce clopidogrel activation." },
      { drug: "Warfarin / Diazepam", risk: "May slow hepatic metabolism." },
    ],
  },
  {
    name: "Cetirizine (Cetzine / Alatrol / Rhinil)",
    generic: "Cetirizine Hydrochloride",
    aliases: ["cetirizine", "cetzine", "zyrtec", "okacet", "alerid", "incid", "alatrol", "atrizin", "cetisoft", "etizin", "rhinil"],
    verified: true,
    dosage: "10 mg antihistamine tablet",
    frequency: "Once daily, preferably in the evening",
    sideEffects: "Mild drowsiness, dry mouth, or fatigue.",
    contraindications: "End-stage renal disease (CrCl < 10 mL/min) or hydroxyzine hypersensitivity.",
    interactions: [
      { drug: "Alcohol / Sedatives", risk: "Additive CNS drowsiness." },
      { drug: "Theophylline", risk: "Slight reduction in cetirizine clearance." },
    ],
  },
  {
    name: "Levocetirizine + Montelukast (Montair LC)",
    generic: "Montelukast 10 mg + Levocetirizine 5 mg",
    aliases: ["montair", "montair lc", "montek lc", "levocetirizine", "montelukast", "telekast"],
    verified: true,
    dosage: "10 mg / 5 mg combination tablet",
    frequency: "Once daily in the evening",
    sideEffects: "Mild drowsiness, dry mouth, headache, or rare sleep/mood changes.",
    contraindications: "Severe renal impairment or hypersensitivity to piperazine derivatives.",
    interactions: [
      { drug: "Phenobarbital / Rifampin", risk: "May reduce montelukast plasma levels." },
      { drug: "Alcohol", risk: "Increases sedation." },
    ],
  },
  {
    name: "Fexofenadine (Allegra / Telfast / Fexo)",
    generic: "Fexofenadine Hydrochloride",
    aliases: ["fexofenadine", "allegra", "histafree", "fexova", "axodin", "dinafex", "fenadin", "fexo", "fexofast", "fixal", "ritch", "telfast", "vifas"],
    verified: true,
    dosage: "120 mg / 180 mg non-drowsy tablet",
    frequency: "Once daily with water (avoid fruit juice)",
    sideEffects: "Headache, mild nausea, or uncommon dizziness.",
    contraindications: "Hypersensitivity to fexofenadine.",
    interactions: [
      { drug: "Apple/Orange/Grapefruit Juice", risk: "Reduces oral bioavailability significantly." },
      { drug: "Antacids (Al/Mg)", risk: "Separate by 2 hours to prevent reduced absorption." },
    ],
  },
  {
    name: "Atorvastatin (Atorva / Lipitor)",
    generic: "Atorvastatin Calcium",
    aliases: ["atorvastatin", "atorva", "lipitor", "tonact", "storvas", "atorlip"],
    verified: true,
    dosage: "10 mg / 20 mg / 40 mg tablet",
    frequency: "Once daily, evening or anytime consistently",
    sideEffects: "Mild muscle ache (myalgia), elevated liver transaminases, or dyspepsia.",
    contraindications: "Active liver disease, unexplained persistent transaminase elevation, pregnancy, or breastfeeding.",
    interactions: [
      { drug: "Clarithromycin / Grapefruit Juice", risk: "Increases statin blood concentration and myopathy risk." },
      { drug: "Gemfibrozil", risk: "Markedly increases rhabdomyolysis risk." },
    ],
  },
  {
    name: "Telmisartan (Telma / Micardis)",
    generic: "Telmisartan (ARB)",
    aliases: ["telmisartan", "telma", "telmikind", "micardis", "tazloc", "telsartan"],
    verified: true,
    dosage: "40 mg tablet",
    frequency: "Once daily at the same time",
    sideEffects: "Lightheadedness, mild hyperkalemia, or back discomfort.",
    contraindications: "Pregnancy (teratogenic), severe biliary obstruction, or concurrent aliskiren in diabetes.",
    interactions: [
      { drug: "Potassium Supplements / Spironolactone", risk: "Risk of elevated serum potassium (hyperkalemia)." },
      { drug: "NSAIDs / Lithium", risk: "Can impair renal function and elevate lithium." },
    ],
  },
  {
    name: "Losartan (Losar / Cozaar)",
    generic: "Losartan Potassium",
    aliases: ["losartan", "losar", "cozaar", "repace", "alsartan"],
    verified: true,
    dosage: "50 mg tablet",
    frequency: "Once or twice daily as directed",
    sideEffects: "Dizziness on standing, mild fatigue, or hyperkalemia.",
    contraindications: "Pregnancy or severe hepatic/biliary dysfunction.",
    interactions: [
      { drug: "Potassium-sparing Diuretics", risk: "Increases hyperkalemia risk." },
      { drug: "NSAIDs", risk: "Attenuates antihypertensive action." },
    ],
  },
  {
    name: "Clopidogrel (Clopilet / Plavix)",
    generic: "Clopidogrel Bisulfate",
    aliases: ["clopidogrel", "clopilet", "plavix", "deplatt", "clavix"],
    verified: true,
    dosage: "75 mg antiplatelet tablet",
    frequency: "Once daily",
    sideEffects: "Easy bruising, prolonged bleeding from minor cuts, or dyspepsia.",
    contraindications: "Active pathological bleeding (peptic ulcer or intracranial hemorrhage).",
    interactions: [
      { drug: "Omeprazole / Esomeprazole", risk: "Reduces active clopidogrel metabolite formation." },
      { drug: "Warfarin / NSAIDs", risk: "Substantially increases bleeding risk." },
    ],
  },
  {
    name: "Levothyroxine (Thyronorm / Eltroxin)",
    generic: "Levothyroxine Sodium",
    aliases: ["levothyroxine", "thyronorm", "eltroxin", "thyrox", "synthroid"],
    verified: true,
    dosage: "25 mcg / 50 mcg / 100 mcg tablet",
    frequency: "Once daily on an empty stomach 45–60 min before breakfast",
    sideEffects: "Palpitations, jitteriness, heat intolerance, or weight loss if over-dosed.",
    contraindications: "Untreated adrenal insufficiency or acute myocardial infarction.",
    interactions: [
      { drug: "Calcium / Iron Supplements", risk: "Bind levothyroxine in gut; separate by at least 4 hours." },
      { drug: "Warfarin", risk: "Enhances anticoagulant response." },
    ],
  },
  {
    name: "Diclofenac (Voveran / Voltaren)",
    generic: "Diclofenac Sodium",
    aliases: ["diclofenac", "voveran", "voltaren", "dynapar", "reactin"],
    verified: true,
    dosage: "50 mg enteric-coated tablet",
    frequency: "Twice daily after meals as prescribed",
    sideEffects: "Gastric acidity, nausea, fluid retention, or elevated blood pressure.",
    contraindications: "Active GI ulcer, severe heart failure, CABG perioperative pain, or renal failure.",
    interactions: [
      { drug: "Anticoagulants / SSRIs", risk: "Raises risk of gastrointestinal bleeding." },
      { drug: "Lithium / Methotrexate", risk: "Reduces renal clearance." },
    ],
  },
  {
    name: "Aceclofenac (Zerodol)",
    generic: "Aceclofenac",
    aliases: ["aceclofenac", "zerodol", "hifenac", "acemiz"],
    verified: true,
    dosage: "100 mg tablet",
    frequency: "Twice daily after meals",
    sideEffects: "Dyspepsia, abdominal discomfort, mild dizziness.",
    contraindications: "Active GI bleeding, severe hepatic/renal failure, third-trimester pregnancy.",
    interactions: [
      { drug: "Warfarin / Aspirin", risk: "Increases bleeding risk." },
      { drug: "Diuretics", risk: "May reduce diuretic efficacy." },
    ],
  },
  {
    name: "Ciprofloxacin (Ciplox)",
    generic: "Ciprofloxacin Hydrochloride",
    aliases: ["ciprofloxacin", "ciplox", "cifran", "cipro"],
    verified: true,
    dosage: "500 mg fluoroquinolone tablet",
    frequency: "Twice daily for prescribed duration",
    sideEffects: "Nausea, diarrhea, photosensitivity, or rare tendon inflammation.",
    contraindications: "History of fluoroquinolone tendinitis/rupture, myasthenia gravis, or concurrent tizanidine.",
    interactions: [
      { drug: "Tizanidine", risk: "Contraindicated due to severe hypotension and sedation." },
      { drug: "Dairy / Calcium / Iron", risk: "Chelates drug and blocks absorption." },
    ],
  },
  {
    name: "Ondansetron (Emeset / Zofran)",
    generic: "Ondansetron Hydrochloride",
    aliases: ["ondansetron", "emeset", "ondem", "zofran", "vomikind"],
    verified: true,
    dosage: "4 mg / 8 mg tablet",
    frequency: "Every 8 hours as needed for nausea",
    sideEffects: "Headache, constipation, or mild drowsiness.",
    contraindications: "Congenital long QT syndrome or concurrent apomorphine.",
    interactions: [
      { drug: "Apomorphine", risk: "Profound hypotension and loss of consciousness." },
      { drug: "QT-prolonging Agents", risk: "Additive cardiac conduction risk." },
    ],
  },
  {
    name: "Salbutamol (Asthalin / Ventolin)",
    generic: "Albuterol / Salbutamol Sulfate",
    aliases: ["salbutamol", "asthalin", "ventolin", "albuterol"],
    verified: true,
    dosage: "100 mcg/puff MDI inhaler",
    frequency: "1–2 puffs every 4–6 hours as needed for bronchospasm",
    sideEffects: "Fine hand tremor, palpitations, mild tachycardia, or throat irritation.",
    contraindications: "Hypersensitivity to sympathomimetic amines.",
    interactions: [
      { drug: "Non-selective Beta-Blockers", risk: "Antagonize bronchodilation and trigger bronchospasm." },
      { drug: "Loop Diuretics", risk: "Additive hypokalemia risk." },
    ],
  },
  {
    name: "Metronidazole (Flagyl / Metro / Amodis)",
    generic: "Metronidazole",
    aliases: ["metronidazole", "flagyl", "metrogyl", "aristogyl", "amodis", "filmet", "flamyd", "metro", "metsina", "nidazyl"],
    verified: true,
    dosage: "400 mg tablet",
    frequency: "Three times daily after meals as prescribed",
    sideEffects: "Metallic taste, nausea, dark urine (harmless), or headache.",
    contraindications: "First-trimester pregnancy (relative) or recent disulfiram/alcohol intake.",
    interactions: [
      { drug: "Alcohol", risk: "Causes severe disulfiram-like flushing, vomiting, and cramps." },
      { drug: "Warfarin", risk: "Potentiates anticoagulation." },
    ],
  },
  {
    name: "Cefixime (Taxim-O / Zifi)",
    generic: "Cefixime Trihydrate",
    aliases: ["cefixime", "taxim-o", "taxim", "zifi", "mahacef"],
    verified: true,
    dosage: "200 mg cephalosporin tablet",
    frequency: "Twice daily as prescribed",
    sideEffects: "Loose stools, mild stomach upset, or skin rash.",
    contraindications: "Severe cephalosporin or penicillin anaphylaxis history.",
    interactions: [
      { drug: "Warfarin", risk: "May increase INR slightly." },
      { drug: "Carbamazepine", risk: "May raise carbamazepine blood levels." },
    ],
  },
  {
    name: "Vitamin D3 (Cholecalciferol)",
    generic: "Cholecalciferol",
    aliases: ["vitamin d3", "cholecalciferol", "uprise d3", "d-rise", "calcirol", "shelcal"],
    verified: true,
    dosage: "60,000 IU weekly or 1,000–2,000 IU daily",
    frequency: "With largest meal for optimal fat-soluble absorption",
    sideEffects: "Safe at standard doses; excess causes hypercalcemia and kidney stones.",
    contraindications: "Hypercalcemia, hypervitaminosis D, or sarcoidosis.",
    interactions: [
      { drug: "Thiazide Diuretics", risk: "Additive risk of elevated serum calcium." },
      { drug: "Digoxin", risk: "Hypercalcemia increases digoxin toxicity risk." },
    ],
  },
  {
    name: "Electral ORS (Oral Rehydration Salts)",
    generic: "WHO Glucose-Electrolyte Formula",
    aliases: ["ors", "electral", "oral rehydration", "enerzal"],
    verified: true,
    dosage: "21.8 g sachet in 1 liter clean water",
    frequency: "Sip frequently after each loose stool or dehydration episode",
    sideEffects: "Mild nausea if drunk too quickly.",
    contraindications: "Intestinal obstruction, severe persistent vomiting, or anuria.",
    interactions: [],
  },
  {
    name: "Esomeprazole (Maxpro / Sergel / Nexum)",
    generic: "Esomeprazole Magnesium",
    aliases: ["esomeprazole", "esonix", "esoral", "exium", "maxima", "maxpro", "nexcap", "nexum", "opton", "progut", "sergel", "nexium"],
    verified: true,
    dosage: "20 mg / 40 mg gastro-resistant capsule",
    frequency: "Once daily 30–60 minutes before breakfast",
    sideEffects: "Headache, mild abdominal bloating, nausea, or low magnesium on prolonged therapy.",
    contraindications: "Known hypersensitivity to proton pump inhibitors or concurrent rilpivirine.",
    interactions: [
      { drug: "Clopidogrel", risk: "May reduce CYP2C19 activation of clopidogrel." },
      { drug: "Methotrexate", risk: "High-dose methotrexate elimination may be delayed." },
    ],
  },
  {
    name: "Montelukast (Montair / Monas / Lumona)",
    generic: "Montelukast Sodium",
    aliases: ["montelukast", "lumona", "m-kast", "monas", "montair", "montene", "montex", "odmon", "provair", "trilock", "singulair"],
    verified: true,
    dosage: "10 mg film-coated tablet (5 mg chewable pediatric)",
    frequency: "Once daily in the evening for asthma/allergic rhinitis prophylaxis",
    sideEffects: "Mild headache, upper respiratory discomfort, or rare sleep/mood changes.",
    contraindications: "Not for acute asthma attack relief; hypersensitivity to montelukast.",
    interactions: [
      { drug: "Phenobarbital / Rifampin", risk: "Hepatic enzyme induction lowers montelukast levels." },
    ],
  },
  {
    name: "Baclofen (Beklo / Baclon / Flexibac)",
    generic: "Baclofen (Muscle Relaxant)",
    aliases: ["baclofen", "bacaid", "backtone", "baclon", "bacmax", "beklo", "flexibac", "flexilax", "lioresal"],
    verified: true,
    dosage: "10 mg tablet (titrated clinically)",
    frequency: "Usually 2–3 times daily with food; never stop abruptly",
    sideEffects: "Drowsiness, dizziness, muscle weakness, nausea, or fatigue.",
    contraindications: "Hypersensitivity; caution in renal impairment, epilepsy, and peptic ulcer disease.",
    interactions: [
      { drug: "Alcohol / CNS Depressants", risk: "Severe additive sedation and respiratory depression." },
      { drug: "Antihypertensives", risk: "May potentiate blood pressure reduction." },
    ],
  },
  {
    name: "Fluconazole (Flugal / Canazole / Diflu)",
    generic: "Fluconazole (Antifungal)",
    aliases: ["fluconazole", "canazole", "candinil", "conaz", "diflu", "flugal", "lucan-r", "omastin", "forcan"],
    verified: true,
    dosage: "150 mg single dose or 50–200 mg daily",
    frequency: "As prescribed by physician based on fungal infection site",
    sideEffects: "Nausea, abdominal discomfort, headache, or transient liver enzyme elevation.",
    contraindications: "QT-prolonging drugs (terfenadine/cisapride/pimozide) and severe azole allergy.",
    interactions: [
      { drug: "Warfarin", risk: "Markedly increases prothrombin time / INR." },
      { drug: "Statins / Sulfonylureas", risk: "Inhibits CYP2C9/CYP3A4 metabolism." },
    ],
  },
  {
    name: "Ketoconazole (Ketoral / Nizoder / Dancel)",
    generic: "Ketoconazole (Topical Shampoo / Cream / Tablet)",
    aliases: ["ketoconazole", "dancel", "ketocon", "ketoral", "ketotab", "ketozol", "nizoder", "nizoral"],
    verified: true,
    dosage: "2% topical shampoo/cream (or 200 mg tablet when strictly prescribed)",
    frequency: "Topical: 2–3 times weekly on affected area; oral only under specialist monitoring",
    sideEffects: "Topical: mild scalp/skin dryness. Oral: nausea or significant hepatotoxicity risk.",
    contraindications: "Acute/chronic liver disease (oral form); hypersensitivity to azole antifungals.",
    interactions: [
      { drug: "Simvastatin / Atorvastatin (Oral)", risk: "Strong CYP3A4 inhibition increases myopathy risk." },
      { drug: "QT-prolonging Agents", risk: "Risk of cardiac arrhythmias with systemic use." },
    ],
  },
  {
    name: "Clonazepam (Rivotril / Disopan / Denixil)",
    generic: "Clonazepam (Benzodiazepine)",
    aliases: ["clonazepam", "denixil", "disopan", "leptic", "rivotril", "klonopin"],
    verified: true,
    dosage: "0.5 mg / 1 mg / 2 mg prescription tablet",
    frequency: "Strictly as prescribed; avoid abrupt discontinuation",
    sideEffects: "Drowsiness, impaired coordination, dizziness, and physical dependence risk.",
    contraindications: "Severe respiratory insufficiency, acute narrow-angle glaucoma, severe liver disease, sleep apnea.",
    interactions: [
      { drug: "Opioids / Alcohol", risk: "Life-threatening sedation and respiratory depression." },
      { drug: "Other CNS Depressants", risk: "Additive psychomotor impairment." },
    ],
  },
  {
    name: "Vitamin B Complex + Zinc (Bicozin)",
    generic: "Multivitamin B-Complex + Elemental Zinc",
    aliases: ["bicozin", "b complex", "vitamin b", "becosules", "zincovit"],
    verified: true,
    dosage: "Standard daily nutritional tablet/syrup",
    frequency: "Once daily after a meal",
    sideEffects: "Bright yellow urine (harmless riboflavin) or mild nausea if taken empty-stomach.",
    contraindications: "Hypersensitivity to any vitamin component or severe copper deficiency with excess zinc.",
    interactions: [
      { drug: "Tetracyclines / Fluoroquinolones", risk: "Zinc may chelate antibiotics; separate doses by 2 hours." },
    ],
  },
];

function scoreSimilarity(query: string, candidate: string): number {
  const q = query.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  const c = candidate.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (!q || !c) return 0;
  if (q === c) return 100;
  if (q.includes(c) || c.includes(q)) return 85;

  const qTokens = q.split(/\s+/).filter((t) => t.length >= 3);
  const cTokens = c.split(/\s+/).filter((t) => t.length >= 3);
  let hits = 0;
  for (const qt of qTokens) {
    for (const ct of cTokens) {
      if (qt === ct) hits += 3;
      else if (ct.startsWith(qt) || qt.startsWith(ct)) hits += 2;
      else if (qt.length >= 4 && ct.includes(qt)) hits += 1;
    }
  }
  return hits * 15;
}

export function findMedicineInKnowledgeBase(query: string): (MedicineRecord & { score: number }) | null {
  const clean = (query || "").trim();
  if (!clean) return null;

  let best: (MedicineRecord & { score: number }) | null = null;
  for (const med of MEDICINE_KB) {
    const candidates = [med.name, med.generic, ...med.aliases];
    let topScore = 0;
    for (const cand of candidates) {
      topScore = Math.max(topScore, scoreSimilarity(clean, cand));
    }
    if (topScore >= 30 && (!best || topScore > best.score)) {
      best = { ...med, score: topScore };
    }
  }
  return best;
}

async function queryOpenFdaDrugLabel(query: string): Promise<MedicineRecord | null> {
  const tokens = query
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+(mg|mcg|ml|g)$/i.test(w));

  const term = tokens[0];
  if (!term) return null;

  try {
    const search = encodeURIComponent(`openfda.brand_name:"${term}"+openfda.generic_name:"${term}"`);
    const url = `https://api.fda.gov/drug/label.json?search=${search}&limit=1`;
    const resp = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 6000);
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const item = data?.results?.[0];
    if (!item) return null;

    const brand = item.openfda?.brand_name?.[0] || term;
    const generic = item.openfda?.generic_name?.[0] || item.openfda?.substance_name?.[0] || "Registered Compound";
    const dosageText = (item.dosage_and_administration?.[0] || "See official label instructions").slice(0, 140);
    const sideEffectsText = (item.adverse_reactions?.[0] || item.warnings?.[0] || "Consult prescribing label for adverse effects.").slice(0, 260);
    const contraText = (item.contraindications?.[0] || item.warnings_and_cautions?.[0] || "Hypersensitivity to active ingredients.").slice(0, 240);
    const interactionText = (item.drug_interactions?.[0] || "").slice(0, 220);

    return {
      name: brand,
      generic,
      aliases: [],
      verified: true,
      dosage: item.openfda?.dosage_form?.[0] || "Standard Clinical Strength",
      frequency: dosageText,
      sideEffects: sideEffectsText,
      contraindications: contraText,
      interactions: interactionText
        ? [{ drug: "Label Drug Interactions", risk: interactionText }]
        : [{ drug: "Concurrent Medications", risk: "Verify with a pharmacist before combining therapies." }],
      source: "OpenFDA Drug Label Registry",
    };
  } catch {
    return null;
  }
}

export function createMedicineRouter() {
  const router = express.Router();

  router.get(["/api/medicines/catalog", "/medicines/catalog"], (_req, res) => {
    res.json({
      count: MEDICINE_KB.length,
      medicines: MEDICINE_KB.map((m) => ({ name: m.name, generic: m.generic, dosage: m.dosage })),
    });
  });

  router.post(["/api/identify-medicine", "/identify-medicine"], async (req, res) => {
    const { text, image, ocrText, predictedBrand, predictedConfidence, language } = req.body || {};
    const combinedQuery = [text, predictedBrand, ocrText].filter(Boolean).join(" ").trim();

    if (!image && !combinedQuery) {
      return res.status(400).json({ error: "Please provide a medicine name, OCR text, or image." });
    }

    const medicineSystemInstruction = `You are a professional clinical drug information verification system. You translate scanned pill strips, labels or text searches into accurate chemical formulations, side effects, precautions, CDSCO/FDA status flags and safe dosage outlines.
CRITICAL: Write all text values in: ${language || "English"}.
Output JSON shape:
{
  "name": string,
  "generic": string,
  "verified": boolean,
  "dosage": string,
  "frequency": string,
  "sideEffects": string,
  "contraindications": string,
  "interactions": [{"drug": string, "risk": string}]
}`;

    // 1. Try Gemini Vision / Text if API key is configured
    if (hasConfiguredGeminiKey()) {
      try {
        let contents: any = [];
        if (image) {
          const base64Data = String(image).replace(/^data:image\/\w+;base64,/, "");
          contents = [
            { inlineData: { mimeType: "image/jpeg", data: base64Data } },
            {
              text: `Identify the medicine packaging, strip, or prescription label shown in this image.${
                ocrText ? ` Detected OCR text: "${ocrText}".` : ""
              } Extract active ingredients, dosage, verification status, safe intake schedule, side effects, and key drug interactions in ${language || "English"}.`,
            },
          ];
        } else {
          contents = [`Extract clinical pharmacological details for "${combinedQuery}" in ${language || "English"}.`];
        }

        const response = await aiClient.models.generateContent({
          model: "gemini-2.5-flash",
          contents,
          config: {
            systemInstruction: medicineSystemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                generic: { type: Type.STRING },
                verified: { type: Type.BOOLEAN },
                dosage: { type: Type.STRING },
                frequency: { type: Type.STRING },
                sideEffects: { type: Type.STRING },
                contraindications: { type: Type.STRING },
                interactions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      drug: { type: Type.STRING },
                      risk: { type: Type.STRING },
                    },
                    required: ["drug", "risk"],
                  },
                },
              },
              required: ["name", "generic", "verified", "dosage", "frequency", "sideEffects", "contraindications", "interactions"],
            },
          },
        });
        const data = JSON.parse(response.text || "{}");
        if (data?.name) return res.json(data);
      } catch (err: any) {
        console.warn("Gemini medicine error, trying clinical registry / OpenFDA / Groq:", err?.message || err);
      }
    }

    // 2. Try curated/trained local pharmacopeia match (fast & verified for Indian/BD + global drugs)
    const primaryTarget = (text || predictedBrand || ocrText || "").trim();
    const kbMatch = findMedicineInKnowledgeBase(primaryTarget) || findMedicineInKnowledgeBase(combinedQuery);
    if (kbMatch && kbMatch.score >= 70) {
      return res.json({
        ...kbMatch,
        source: predictedBrand
          ? `HandwrittenRxCNN (${predictedBrand}${predictedConfidence ? ` · ${predictedConfidence}%` : ""}) + Clinical Registry`
          : "Clinical Pharmacopeia Registry",
      });
    }

    // 3. Try live OpenFDA Drug Label API extraction
    if (combinedQuery) {
      const fdaResult = await queryOpenFdaDrugLabel(combinedQuery);
      if (fdaResult) {
        return res.json(fdaResult);
      }
    }

    // 4. Try Groq LLM fallback if configured
    if (combinedQuery) {
      try {
        const groqData = await groqJsonFallback(
          medicineSystemInstruction,
          `Extract official pharmacological info for "${combinedQuery}" in ${language || "English"}.`
        );
        if (groqData?.name) return res.json(groqData);
      } catch (err: any) {
        console.warn("Groq medicine fallback unavailable:", err?.message || err);
      }
    }

    // 5. Return fuzzy KB match if partial match found, or helpful OCR guidance
    if (kbMatch) {
      return res.json(kbMatch);
    }

    return res.json({
      name: combinedQuery ? `Unmatched Compound (${combinedQuery.slice(0, 48)})` : "Label Text Not Clear",
      generic: ocrText
        ? `Extracted OCR text: "${ocrText.slice(0, 80)}"`
        : "No clear medicine name detected in image",
      verified: false,
      dosage: "Verify printed strength (mg/mL) on strip",
      frequency: "Follow your prescribing doctor's label instructions",
      sideEffects: "Could not match an exact entry in the local or OpenFDA registry. Try typing the generic or brand name directly in the search bar.",
      contraindications: "Consult a licensed pharmacist or physician before taking an unidentified medication.",
      interactions: [
        {
          drug: "Unverified Label",
          risk: "Upload a sharper close-up photo of the medicine name or search the generic ingredient name.",
        },
      ],
    });
  });

  return router;
}
