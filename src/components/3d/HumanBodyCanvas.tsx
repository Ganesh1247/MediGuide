import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BodyRegion } from "../../types";

export interface HumanBodyCanvasProps {
  onRegionHover: (region: BodyRegion | null) => void;
  onRegionSelect: (region: BodyRegion) => void;
  selectedRegionId: string | null;
}

export const BODY_REGIONS: BodyRegion[] = [
  {
    id: "head",
    label: "Head & Brain",
    color: "#38BDF8",
    icon: "🧠",
    symptoms: ["Severe Headache", "Dizziness", "Confusion", "Numbness in Face"],
    description: "Cranial vault housing the cerebrum, cerebellum, and brainstem.",
  },
  {
    id: "eyes",
    label: "Eyes & Vision",
    color: "#38BDF8",
    icon: "👁️",
    symptoms: ["Blurry Vision", "Double Vision", "Eye Pain", "Light Sensitivity"],
    description: "Ocular globes, corneas, and optic nerve pathways.",
  },
  {
    id: "ears",
    label: "Ears & Hearing",
    color: "#A78BFA",
    icon: "👂",
    symptoms: ["Hearing Loss", "Tinnitus (Ringing)", "Ear Ache", "Vertigo"],
    description: "Auricles, auditory canals, cochlea, and vestibular balance system.",
  },
  {
    id: "neck",
    label: "Neck & Throat",
    color: "#22D3EE",
    icon: "🩺",
    symptoms: ["Sore Throat", "Swollen Glands", "Neck Stiffness", "Difficulty Swallowing"],
    description: "Cervical airway (trachea), thyroid gland, and cervical vertebrae.",
  },
  {
    id: "chest",
    label: "Chest & Heart",
    color: "#F87171",
    icon: "❤️",
    symptoms: ["Chest Pain", "Shortness of Breath", "Palpitations", "Coughing"],
    description: "Thoracic cavity protecting the heart, lungs, and ribcage.",
  },
  {
    id: "abdomen",
    label: "Abdomen & Digestion",
    color: "#FBBF24",
    icon: "🩻",
    symptoms: ["Stomach Pain", "Bloating", "Nausea", "Indigestion"],
    description: "Upper and mid-abdominal organs including liver, stomach, and intestines.",
  },
  {
    id: "pelvis",
    label: "Pelvis & Hips",
    color: "#FB923C",
    icon: "🦴",
    symptoms: ["Lower Abdominal Pain", "Hip Stiffness", "Urinary Discomfort", "Groin Strain"],
    description: "Pelvic girdle, hip joints, and lower visceral organs.",
  },
  {
    id: "back",
    label: "Back & Spine",
    color: "#38BDF8",
    icon: "🦴",
    symptoms: ["Lower Back Pain", "Spinal Stiffness", "Nerve Pain", "Sciatica"],
    description: "Posterior thoracic and lumbar vertebral column and spinal cord.",
  },
  {
    id: "left_arm",
    label: "Left Arm",
    color: "#22D3EE",
    icon: "💪",
    symptoms: ["Left Shoulder Pain", "Arm Weakness", "Radiating Pain", "Elbow Stiffness"],
    description: "Left shoulder joint, humerus, elbow, radius, and ulna.",
  },
  {
    id: "right_arm",
    label: "Right Arm",
    color: "#22D3EE",
    icon: "💪",
    symptoms: ["Right Shoulder Pain", "Joint Ache", "Muscle Strain", "Forearm Numbness"],
    description: "Right shoulder joint, humerus, elbow, radius, and ulna.",
  },
  {
    id: "hands",
    label: "Hands & Wrists",
    color: "#34D399",
    icon: "✋",
    symptoms: ["Wrist Pain", "Finger Tingling", "Grip Weakness", "Joint Swelling"],
    description: "Carpals, metacarpals, phalanges, and fine motor tendons.",
  },
  {
    id: "left_leg",
    label: "Left Leg",
    color: "#10B981",
    icon: "🦵",
    symptoms: ["Left Knee Pain", "Thigh Cramp", "Calf Swelling", "Sciatic Pull"],
    description: "Left femur, patella, knee joint, tibia, and fibula.",
  },
  {
    id: "right_leg",
    label: "Right Leg",
    color: "#10B981",
    icon: "🦵",
    symptoms: ["Right Knee Pain", "Shin Splints", "Muscle Cramp", "Leg Heaviness"],
    description: "Right femur, patella, knee joint, tibia, and fibula.",
  },
  {
    id: "feet",
    label: "Feet & Ankles",
    color: "#34D399",
    icon: "🦶",
    symptoms: ["Ankle Swelling", "Heel Pain", "Numb Toes", "Arch Ache"],
    description: "Ankle talus, tarsals, metatarsals, and plantar support arches.",
  },
];

const REVEALED_ANATOMY_MAP: Record<string, { organs: string; system: string }> = {
  head: { organs: "Cerebrum • Cerebellum • Brainstem", system: "Central Nervous System" },
  eyes: { organs: "Cornea • Iris • Optic Nerve Tracts", system: "Ocular Visual Pathway" },
  ears: { organs: "Auricle • Cochlea • Semicircular Canals", system: "Auditory & Balance System" },
  neck: { organs: "Trachea • Thyroid Gland • C1–C7 Spine", system: "Cervical Airway & Endocrine" },
  chest: { organs: "Beating Heart • Lungs • Ribcage", system: "Cardiopulmonary Cavity" },
  abdomen: { organs: "Liver • Stomach • Small & Large Intestine", system: "Gastrointestinal System" },
  pelvis: { organs: "Iliac Crest • Sacrum • Pelvic Cavity", system: "Pelvic Girdle" },
  back: { organs: "Thoracic & Lumbar Vertebrae • Spinal Cord", system: "Axial Vertebral Column" },
  left_arm: { organs: "Left Humerus • Radius & Ulna • Elbow Joint", system: "Left Upper Extremity" },
  right_arm: { organs: "Right Humerus • Radius & Ulna • Elbow Joint", system: "Right Upper Extremity" },
  hands: { organs: "Carpals • Metacarpals • Phalanges", system: "Distal Upper Extremities" },
  left_leg: { organs: "Left Femur • Patella • Tibia & Fibula", system: "Left Lower Extremity" },
  right_leg: { organs: "Right Femur • Patella • Tibia & Fibula", system: "Right Lower Extremity" },
  feet: { organs: "Ankle Talus • Tarsals • Metatarsal Arch", system: "Distal Lower Extremities" },
};

type ViewMode = "reveal" | "skin" | "xray";

interface InternalOrganEntry {
  regionId: string;
  mesh: THREE.Mesh;
  baseEmissive: number;
  baseOpacity: number;
  pulse?: boolean;
}

function buildInternalAnatomy(entries: InternalOrganEntry[]): THREE.Group {
  const group = new THREE.Group();

  const register = (
    regionId: string,
    geometry: THREE.BufferGeometry,
    color: number,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    opts: { opacity?: number; emissiveIntensity?: number; pulse?: boolean; roughness?: number } = {}
  ) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: opts.emissiveIntensity ?? 0.35,
      roughness: opts.roughness ?? 0.38,
      metalness: 0.05,
      transparent: true,
      opacity: opts.opacity ?? 0.92,
      depthWrite: true,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    mesh.userData = { regionId, isInternalOrgan: true, baseScale: scale };
    group.add(mesh);
    entries.push({
      regionId,
      mesh,
      baseEmissive: opts.emissiveIntensity ?? 0.35,
      baseOpacity: opts.opacity ?? 0.92,
      pulse: opts.pulse,
    });
    return mesh;
  };

  // Helper to place a bone cylinder cleanly between two exact 3D joint coordinates
  const registerBoneBetween = (
    regionId: string,
    p1: [number, number, number],
    p2: [number, number, number],
    rTop: number,
    rBot: number,
    color = 0xf1f5f9
  ) => {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const mid = v1.clone().add(v2).multiplyScalar(0.5);
    const dir = v2.clone().sub(v1);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );
    const euler = new THREE.Euler().setFromQuaternion(quat);
    register(
      regionId,
      new THREE.CylinderGeometry(rTop, rBot, len, 12),
      color,
      [mid.x, mid.y, mid.z],
      [euler.x, euler.y, euler.z],
      [1, 1, 1],
      { emissiveIntensity: 0.22, roughness: 0.45 }
    );
  };

  // ── 1. Head & Brain (Cerebrum lobes, Cerebellum, Brainstem) ──
  register("head", new THREE.SphereGeometry(0.052, 22, 18), 0x60a5fa, [-0.025, 1.70, -0.028], [0, 0, 0.08], [0.85, 0.95, 1.25], {
    emissiveIntensity: 0.45,
  });
  register("head", new THREE.SphereGeometry(0.052, 22, 18), 0x60a5fa, [0.025, 1.70, -0.028], [0, 0, -0.08], [0.85, 0.95, 1.25], {
    emissiveIntensity: 0.45,
  });
  register("head", new THREE.SphereGeometry(0.032, 16, 12), 0x38bdf8, [0, 1.635, -0.062], [0, 0, 0], [1.35, 0.72, 0.88]);
  register("head", new THREE.CylinderGeometry(0.012, 0.010, 0.085, 12), 0x93c5fd, [0, 1.585, -0.048], [-0.12, 0, 0]);

  // ── 2. Eyes & Optic Nerves ──
  for (const side of [-1, 1]) {
    register("eyes", new THREE.SphereGeometry(0.015, 16, 16), 0xf8fafc, [side * 0.031, 1.678, 0.048], [0, 0, 0], [1, 1, 1], {
      emissiveIntensity: 0.45,
    });
    register("eyes", new THREE.SphereGeometry(0.0075, 12, 12), 0x0ea5e9, [side * 0.031, 1.678, 0.060], [0, 0, 0], [1, 1, 0.6], {
      emissiveIntensity: 0.9,
    });
    registerBoneBetween("eyes", [side * 0.031, 1.678, 0.042], [side * 0.012, 1.670, -0.015], 0.0035, 0.0035, 0x38bdf8);
  }

  // ── 3. Ears: Inner Cochlea & Canal ──
  for (const side of [-1, 1]) {
    register("ears", new THREE.TorusGeometry(0.013, 0.004, 10, 20), 0xc084fc, [side * 0.068, 1.662, -0.038], [0, Math.PI / 2, 0], [1, 1, 1], {
      emissiveIntensity: 0.75,
    });
    registerBoneBetween("ears", [side * 0.075, 1.662, -0.038], [side * 0.042, 1.662, -0.038], 0.0035, 0.0035, 0xa855f7);
  }

  // ── 4. Neck & Throat: Trachea rings + Thyroid + Cervical Spine ──
  for (let i = 0; i < 5; i++) {
    register("neck", new THREE.TorusGeometry(0.013, 0.003, 8, 18), 0x22d3ee, [0, 1.485 + i * 0.014, -0.005], [Math.PI / 2, 0, 0], [1, 1, 1], {
      emissiveIntensity: 0.55,
    });
  }
  register("neck", new THREE.SphereGeometry(0.016, 12, 12), 0xf472b6, [-0.015, 1.505, 0.004], [0, 0, 0], [0.8, 1.2, 0.65], {
    emissiveIntensity: 0.5,
  });
  register("neck", new THREE.SphereGeometry(0.016, 12, 12), 0xf472b6, [0.015, 1.505, 0.004], [0, 0, 0], [0.8, 1.2, 0.65], {
    emissiveIntensity: 0.5,
  });
  for (let i = 0; i < 4; i++) {
    register("neck", new THREE.CylinderGeometry(0.015, 0.015, 0.014, 12), 0xe2e8f0, [0, 1.485 + i * 0.02, -0.065], [0, 0, 0]);
  }

  // ── 5. Chest: Clavicles + Sternum + Ribcage + Lungs + Beating Heart ──
  registerBoneBetween("chest", [0.01, 1.43, 0.015], [0.185, 1.415, -0.075], 0.008, 0.008, 0xf1f5f9);
  registerBoneBetween("chest", [-0.01, 1.43, 0.015], [-0.185, 1.415, -0.075], 0.008, 0.008, 0xf1f5f9);
  register("chest", new THREE.BoxGeometry(0.020, 0.21, 0.012), 0xf1f5f9, [0, 1.32, 0.040], [0.08, 0, 0], [1, 1, 1], {
    opacity: 0.85,
    emissiveIntensity: 0.18,
  });
  for (let i = 0; i < 7; i++) {
    const ry = 1.40 - i * 0.032;
    const rx = 0.085 + Math.sin((i / 6) * Math.PI) * 0.025;
    register(
      "chest",
      new THREE.TorusGeometry(rx, 0.0055, 8, 28, Math.PI * 1.42),
      0xe2e8f0,
      [0, ry, -0.022],
      [Math.PI / 2 + 0.16, 0, -Math.PI * 0.21],
      [1.12, 0.58, 1],
      { opacity: 0.75, emissiveIntensity: 0.14 }
    );
  }
  // Lungs
  for (const side of [-1, 1]) {
    register("chest", new THREE.CapsuleGeometry(0.042, 0.115, 8, 14), 0xfb7185, [side * 0.062, 1.31, -0.018], [0.05, 0, side * 0.1], [0.92, 1.0, 0.82], {
      opacity: 0.62,
      emissiveIntensity: 0.32,
    });
  }
  // Beating Heart + Aortic Arch
  register("chest", new THREE.SphereGeometry(0.038, 18, 16), 0xef4444, [0.020, 1.29, 0.006], [0.22, 0, -0.25], [0.85, 1.15, 0.82], {
    emissiveIntensity: 0.9,
    pulse: true,
  });
  register("chest", new THREE.TorusGeometry(0.018, 0.006, 8, 16, Math.PI), 0xdc2626, [0.010, 1.34, 0.002], [0, 0.3, 0], [1, 1, 1], {
    emissiveIntensity: 0.7,
    pulse: true,
  });

  // ── 6. Abdomen: Multi-lobe Liver + J-Stomach + Intestinal Loop ──
  register("abdomen", new THREE.SphereGeometry(0.050, 16, 14), 0xb45309, [-0.045, 1.09, -0.002], [0, 0, 0.32], [1.22, 0.65, 0.72], {
    emissiveIntensity: 0.4,
  });
  register("abdomen", new THREE.CapsuleGeometry(0.030, 0.055, 8, 14), 0xf59e0b, [0.042, 1.06, 0.002], [0.2, 0, -0.65], [1.0, 1.0, 0.78], {
    emissiveIntensity: 0.45,
  });
  // Ascending / transverse / descending colon frame + coiled small intestine
  registerBoneBetween("abdomen", [-0.068, 0.96, 0.0], [-0.068, 1.03, 0.0], 0.013, 0.013, 0xd97706);
  registerBoneBetween("abdomen", [-0.068, 1.03, 0.0], [0.068, 1.03, 0.0], 0.013, 0.013, 0xd97706);
  registerBoneBetween("abdomen", [0.068, 1.03, 0.0], [0.068, 0.95, 0.0], 0.013, 0.013, 0xd97706);
  register("abdomen", new THREE.TorusKnotGeometry(0.036, 0.009, 48, 8, 2, 3), 0xfbbf24, [0, 0.985, -0.002], [0, 0, 0], [1.2, 0.7, 0.55], {
    emissiveIntensity: 0.35,
  });

  // ── 7. Pelvis & Hips: Iliac Wings + Sacrum + Bladder ──
  for (const side of [-1, 1]) {
    register("pelvis", new THREE.SphereGeometry(0.052, 14, 12), 0xe2e8f0, [side * 0.078, 0.84, -0.025], [0.2, 0, side * -0.4], [0.95, 1.1, 0.42], {
      opacity: 0.82,
      emissiveIntensity: 0.2,
    });
  }
  register("pelvis", new THREE.SphereGeometry(0.030, 14, 12), 0x38bdf8, [0, 0.81, 0.006], [0, 0, 0], [1.0, 0.85, 0.8], {
    emissiveIntensity: 0.5,
  });

  // ── 8. Back & Spine: Thoracic & Lumbar Vertebrae ──
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const vy = 0.78 + t * 0.68;
    const vz = -0.105 + Math.sin(t * Math.PI * 1.4) * 0.015;
    register("back", new THREE.CylinderGeometry(0.018, 0.018, 0.022, 12), 0xf1f5f9, [0, vy, vz], [0, 0, 0], [1, 1, 0.85], {
      emissiveIntensity: 0.28,
    });
    if (i < 15) {
      register("back", new THREE.CylinderGeometry(0.014, 0.014, 0.009, 10), 0x38bdf8, [0, vy + 0.020, vz], [0, 0, 0], [1, 1, 0.85], {
        emissiveIntensity: 0.85,
      });
    }
  }

  // ── 9 & 10. Left & Right Arms (Exact measured centerline anchors!) ──
  const buildArm = (regionId: "left_arm" | "right_arm", s: 1 | -1) => {
    const shoulder: [number, number, number] = [s * 0.203, 1.411, -0.090];
    const elbow: [number, number, number] = [s * 0.326, 1.134, -0.078];
    const wrist: [number, number, number] = [s * 0.449, 0.878, -0.006];

    register(regionId, new THREE.SphereGeometry(0.024, 12, 12), 0x22d3ee, shoulder, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.65 });
    registerBoneBetween(regionId, shoulder, elbow, 0.014, 0.012);
    register(regionId, new THREE.SphereGeometry(0.020, 12, 12), 0x22d3ee, elbow, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.65 });
    // Radius & Ulna pair
    registerBoneBetween(regionId, [elbow[0] - s * 0.007, elbow[1], elbow[2]], [wrist[0] - s * 0.007, wrist[1], wrist[2]], 0.009, 0.008);
    registerBoneBetween(regionId, [elbow[0] + s * 0.007, elbow[1], elbow[2]], [wrist[0] + s * 0.007, wrist[1], wrist[2]], 0.009, 0.008);
  };
  buildArm("left_arm", 1);
  buildArm("right_arm", -1);

  // ── 11. Hands & Wrists ──
  for (const s of [-1, 1]) {
    const wrist: [number, number, number] = [s * 0.449, 0.878, -0.006];
    register("hands", new THREE.SphereGeometry(0.016, 10, 10), 0x34d399, wrist, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.7 });
    for (let f = -1.5; f <= 1.5; f += 1) {
      registerBoneBetween(
        "hands",
        [wrist[0] + s * 0.005, wrist[1] - 0.01, wrist[2] + f * 0.011],
        [wrist[0] + s * 0.016, wrist[1] - 0.085, wrist[2] + f * 0.014],
        0.004,
        0.003,
        0xe2e8f0
      );
    }
  }

  // ── 12 & 13. Left & Right Legs (Exact measured centerline anchors!) ──
  const buildLeg = (regionId: "left_leg" | "right_leg", s: 1 | -1) => {
    const hip: [number, number, number] = [s * 0.106, 0.724, -0.021];
    const knee: [number, number, number] = [s * 0.127, 0.429, -0.058];
    const ankle: [number, number, number] = [s * 0.139, 0.104, -0.067];

    register(regionId, new THREE.SphereGeometry(0.028, 12, 12), 0x10b981, hip, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.6 });
    registerBoneBetween(regionId, hip, knee, 0.020, 0.017);
    register(regionId, new THREE.SphereGeometry(0.024, 12, 12), 0x10b981, knee, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.7 });
    registerBoneBetween(regionId, knee, ankle, 0.016, 0.012);
  };
  buildLeg("left_leg", 1);
  buildLeg("right_leg", -1);

  // ── 14. Feet & Ankles ──
  for (const s of [-1, 1]) {
    const ankle: [number, number, number] = [s * 0.139, 0.104, -0.067];
    register("feet", new THREE.SphereGeometry(0.018, 10, 10), 0x34d399, ankle, [0, 0, 0], [1, 1, 1], { emissiveIntensity: 0.75 });
    registerBoneBetween("feet", [ankle[0], 0.06, ankle[2]], [ankle[0] + s * 0.008, 0.025, 0.08], 0.012, 0.018, 0xe2e8f0);
  }

  return group;
}

export default function HumanBodyCanvas({
  onRegionHover,
  onRegionSelect,
  selectedRegionId,
}: HumanBodyCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const selectedRegionIdRef = useRef<string | null>(selectedRegionId);
  const hoveredRegionRef = useRef<string | null>(null);
  const viewModeRef = useRef<ViewMode>("reveal");
  const genderRef = useRef<"male" | "female">("male");
  const onHoverRef = useRef(onRegionHover);
  const onSelectRef = useRef(onRegionSelect);
  const resetCamRef = useRef<(() => void) | null>(null);

  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [gender, setGender] = useState<"male" | "female">("male");
  const [viewMode, setViewMode] = useState<ViewMode>("reveal");
  const [modelLoaded, setModelLoaded] = useState(false);

  onHoverRef.current = onRegionHover;
  onSelectRef.current = onRegionSelect;

  useEffect(() => {
    selectedRegionIdRef.current = selectedRegionId;
  }, [selectedRegionId]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    genderRef.current = gender;
  }, [gender]);

  useEffect(() => {
    if (!mountRef.current) return;

    const container = mountRef.current;
    const width = container.clientWidth || 480;
    const height = container.clientHeight || 440;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.05, 50);
    camera.position.set(0, 1.0, 2.95);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.25;
    controls.maxDistance = 4.5;
    controls.target.set(0, 0.90, 0);
    controls.update();

    resetCamRef.current = () => {
      camera.position.set(0, 1.0, 2.95);
      controls.target.set(0, 0.90, 0);
      controls.update();
    };

    // Warm, natural neutral studio lighting (prevents greenish skin cast)
    const hemiLight = new THREE.HemisphereLight(0xfff8f3, 0x1e293b, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5ed, 1.55);
    keyLight.position.set(2.2, 3.0, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.75);
    fillLight.position.set(-2.4, 1.5, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x94a3b8, 0.85);
    rimLight.position.set(0, 2.4, -3.0);
    scene.add(rimLight);

    // Subtle floor pedestal ring
    const ringGeom = new THREE.RingGeometry(0.42, 0.45, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const floorRing = new THREE.Mesh(ringGeom, ringMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.002;
    scene.add(floorRing);

    const bodyRoot = new THREE.Group();
    scene.add(bodyRoot);

    const anatomyEntries: InternalOrganEntry[] = [];
    const internalGroup = buildInternalAnatomy(anatomyEntries);
    bodyRoot.add(internalGroup);

    const outerMeshes: THREE.Mesh[] = [];
    const skinColor = new THREE.Color(0xdca98f);

    const buildFemalePositions = (src: Float32Array, regionId: string): Float32Array => {
      const dst = new Float32Array(src.length);
      for (let i = 0; i < src.length; i += 3) {
        let x = src[i];
        let y = src[i + 1];
        let z = src[i + 2];
        const ax = Math.abs(x);
        const sgn = x >= 0 ? 1 : -1;

        const shoulderBell = Math.exp(-((y - 1.39) ** 2) / 0.014);
        const waistBell = Math.exp(-((y - 1.05) ** 2) / 0.011);
        const hipBell = Math.exp(-((y - 0.83) ** 2) / 0.014);

        const isArm = regionId === "left_arm" || regionId === "right_arm" || regionId === "hands";
        if (isArm) {
          // Shift arms seamlessly inward to match narrower female shoulders
          const armFollow = Math.exp(-((y - 1.39) ** 2) / 0.28);
          x -= sgn * 0.032 * armFollow;
          // Slightly slenderer arm silhouette
          const armCenter = sgn * (0.20 + (1.41 - y) * 0.45);
          x = armCenter + (x - armCenter) * 0.88;
        } else {
          // Narrower female shoulders & ribcage
          x *= 1 - 0.14 * shoulderBell;
          // Tapered hourglass waist
          x *= 1 - 0.21 * waistBell;
          z *= 1 - 0.10 * waistBell;
          // Wider hips / pelvis & softer gluteal curve
          if (y >= 0.58 && y <= 0.96) {
            x *= 1 + 0.14 * hipBell;
            if (z < -0.025) z -= 0.024 * hipBell;
          }
        }

        // Anatomical female bust contour on anterior chest
        if (regionId === "chest" || (y >= 1.19 && y <= 1.40 && z > -0.005 && !isArm)) {
          const bustBell = Math.exp(-(((ax - 0.068) ** 2) / 0.0022 + ((y - 1.295) ** 2) / 0.0026));
          z += 0.038 * bustBell;
          y -= 0.006 * bustBell;
        }

        // Slenderer neck & softer jawline
        if (y >= 1.47 && y <= 1.58) {
          const neckBell = Math.exp(-((y - 1.52) ** 2) / 0.003);
          x *= 1 - 0.12 * neckBell;
          z *= 1 - 0.10 * neckBell;
        }
        if (y >= 1.56 && y <= 1.65) {
          const jawBell = Math.exp(-((y - 1.60) ** 2) / 0.0025);
          x *= 1 - 0.10 * jawBell;
        }

        dst[i] = x;
        dst[i + 1] = y;
        dst[i + 2] = z;
      }
      return dst;
    };

    const loader = new GLTFLoader();
    let disposed = false;

    loader.load(
      "/human_body.glb",
      (gltf) => {
        if (disposed) return;

        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const regionId = obj.name || obj.parent?.name || "chest";
            const posAttr = obj.geometry.attributes.position as THREE.BufferAttribute;
            const malePositions = new Float32Array(posAttr.array as Float32Array);
            const femalePositions = buildFemalePositions(malePositions, regionId);

            const mat = new THREE.MeshPhysicalMaterial({
              color: skinColor.clone(),
              roughness: 0.56,
              metalness: 0.0,
              clearcoat: 0.06,
              clearcoatRoughness: 0.65,
              transparent: false,
              opacity: 1.0,
              side: THREE.DoubleSide,
            });
            obj.material = mat;
            obj.userData = { regionId, malePositions, femalePositions };
            outerMeshes.push(obj);
          }
        });

        bodyRoot.add(gltf.scene);
        setModelLoaded(true);
      },
      undefined,
      (err) => {
        console.error("Failed to load human_body.glb:", err);
      }
    );

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    renderer.domElement.style.touchAction = "none";

    let pointerDownPos = { x: 0, y: 0 };
    let isInteracting = false;

    const getRegionAtPointer = (e: PointerEvent): BodyRegion | null => {
      if (outerMeshes.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      const hits = raycaster.intersectObjects(outerMeshes, true);
      if (hits.length === 0) return null;
      const hitId = hits[0].object.userData.regionId as string;
      return BODY_REGIONS.find((r) => r.id === hitId) || null;
    };

    const handleMove = (e: PointerEvent) => {
      const region = getRegionAtPointer(e);
      const isTouch = e.pointerType === "touch";

      if (region) {
        hoveredRegionRef.current = region.id;
        setHoveredRegion(region.id);
        if (!isTouch) {
          onHoverRef.current(region);
          container.style.cursor = "pointer";
        } else {
          onHoverRef.current(null);
        }
      } else {
        hoveredRegionRef.current = null;
        setHoveredRegion(null);
        onHoverRef.current(null);
        container.style.cursor = "grab";
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      isInteracting = true;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      isInteracting = false;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 7) return;

      const region = getRegionAtPointer(e);
      if (region) {
        onSelectRef.current(region);
        if (region.id === "back") {
          bodyRoot.rotation.y = Math.PI;
        }
      }
    };

    renderer.domElement.addEventListener("pointermove", handleMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    let currentMorph = genderRef.current === "female" ? 1.0 : 0.0;
    let appliedMorph = -1.0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      controls.update();

      const activeId = hoveredRegionRef.current || selectedRegionIdRef.current;
      const mode = viewModeRef.current;

      if (!isInteracting && !selectedRegionIdRef.current && !hoveredRegionRef.current) {
        bodyRoot.rotation.y += 0.0025;
      }

      const targetMorph = genderRef.current === "female" ? 1.0 : 0.0;
      currentMorph += (targetMorph - currentMorph) * 0.18;
      if (Math.abs(targetMorph - currentMorph) < 0.003) {
        currentMorph = targetMorph;
      }

      // Subtle female stature adjustment while keeping feet grounded on Y=0
      const targetScaleY = 1.0 - 0.045 * currentMorph;
      bodyRoot.scale.set(1.0, targetScaleY, 1.0);

      if (outerMeshes.length > 0 && Math.abs(currentMorph - appliedMorph) > 0.001) {
        appliedMorph = currentMorph;
        for (const mesh of outerMeshes) {
          const malePos = mesh.userData.malePositions as Float32Array | undefined;
          const femalePos = mesh.userData.femalePositions as Float32Array | undefined;
          if (!malePos || !femalePos) continue;
          const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          for (let i = 0; i < arr.length; i++) {
            arr[i] = malePos[i] + (femalePos[i] - malePos[i]) * currentMorph;
          }
          posAttr.needsUpdate = true;
          if (currentMorph === 0.0 || currentMorph === 1.0) {
            mesh.geometry.computeVertexNormals();
          }
        }
      }

      for (const mesh of outerMeshes) {
        const rid = mesh.userData.regionId as string;
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        const regionMeta = BODY_REGIONS.find((r) => r.id === rid);
        const accentHex = new THREE.Color(regionMeta?.color || "#22D3EE");
        const isActive = rid === activeId;

        let targetOpacity = 1.0;
        if (mode === "xray") {
          targetOpacity = isActive ? 0.24 : 0.16;
        } else if (mode === "reveal") {
          targetOpacity = isActive ? 0.22 : 1.0;
        }

        mat.opacity += (targetOpacity - mat.opacity) * 0.16;
        const shouldBeTransparent = mat.opacity < 0.97;
        if (mat.transparent !== shouldBeTransparent) {
          mat.transparent = shouldBeTransparent;
          mat.depthWrite = !shouldBeTransparent;
          mat.needsUpdate = true;
        }

        const targetColor = isActive ? accentHex : skinColor;
        mat.color.lerp(targetColor, 0.16);

        const targetEmissive = isActive ? accentHex : new THREE.Color(0x000000);
        mat.emissive.lerp(targetEmissive, 0.16);
        mat.emissiveIntensity = isActive ? 0.22 : 0.0;
      }

      for (const entry of anatomyEntries) {
        const mat = entry.mesh.material as THREE.MeshPhysicalMaterial;
        const isActive = entry.regionId === activeId;
        const shouldShow = mode === "xray" || (mode === "reveal" && isActive);

        const targetOpacity = shouldShow ? (isActive ? 1.0 : entry.baseOpacity * 0.8) : 0.0;
        mat.opacity += (targetOpacity - mat.opacity) * 0.16;
        entry.mesh.visible = mat.opacity > 0.02;
        mat.emissiveIntensity = isActive ? entry.baseEmissive * 1.35 : entry.baseEmissive;

        if (entry.pulse) {
          const beat = 1 + Math.pow(Math.max(0, Math.sin(elapsed * 4.5)), 6) * 0.13;
          const base = entry.mesh.userData.baseScale as [number, number, number];
          entry.mesh.scale.set(base[0] * beat, base[1] * beat, base[2] * beat);
        }
      }

      floorRing.rotation.z = elapsed * 0.25;
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.removeEventListener("pointermove", handleMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };
  }, []);

  const activeRegionId = hoveredRegion || selectedRegionId;
  const activeRegionObj = BODY_REGIONS.find((r) => r.id === activeRegionId) || null;
  const revealedInfo = activeRegionId ? REVEALED_ANATOMY_MAP[activeRegionId] : null;

  return (
    <div className="w-full h-full flex flex-col select-none">
      {/* Top Toolbar (positioned cleanly ABOVE the 3D body) */}
      <div className="px-3 pt-3 pb-2 flex flex-wrap items-center justify-between gap-2 z-20 border-b border-white/5 bg-bg-surface/40">
        <div className="flex gap-1 p-1 bg-bg-void/70 border border-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => setGender("male")}
            className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all border-none cursor-pointer ${
              gender === "male" ? "bg-accent text-black" : "bg-transparent text-text-dim hover:text-white"
            }`}
          >
            Male
          </button>
          <button
            type="button"
            onClick={() => setGender("female")}
            className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all border-none cursor-pointer ${
              gender === "female" ? "bg-accent text-black" : "bg-transparent text-text-dim hover:text-white"
            }`}
          >
            Female
          </button>
        </div>

        <div className="flex gap-1 p-1 bg-bg-void/70 border border-white/10 rounded-xl">
          {(
            [
              { id: "reveal", label: "Click Reveal" },
              { id: "skin", label: "Exterior" },
              { id: "xray", label: "X-Ray" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all border-none cursor-pointer ${
                viewMode === m.id ? "bg-accent text-black" : "bg-transparent text-text-dim hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => resetCamRef.current?.()}
            title="Reset 3D Camera"
            className="px-2 py-1 rounded-lg text-[11px] font-black bg-transparent text-text-dim hover:text-white transition-all border-none cursor-pointer"
          >
            ↺
          </button>
        </div>
      </div>

      {/* Unobstructed 3D Viewport */}
      <div className="relative flex-1 min-h-[430px] w-full">
        {!modelLoaded && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 pointer-events-none">
            <div className="w-10 h-10 border-4 border-accent/25 border-t-accent rounded-full animate-spin" />
            <span className="text-[11px] font-black uppercase tracking-[0.25em] text-accent">
              Loading 3D Human Anatomy...
            </span>
          </div>
        )}
        <div ref={mountRef} className="w-full h-full min-h-[430px]" />
      </div>

      {/* Bottom Context Strip (never overlaps the body!) */}
      <div className="px-4 py-3 border-t border-white/10 bg-bg-elevated/60 backdrop-blur-md">
        {activeRegionObj && revealedInfo ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl shrink-0">{activeRegionObj.icon}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-white uppercase tracking-wide">
                    {activeRegionObj.label}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
                    {revealedInfo.system}
                  </span>
                </div>
                <p className="text-[11px] text-text-secondary truncate">
                  {revealedInfo.organs}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-dim shrink-0 hidden sm:inline">
              Drag to orbit
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-text-secondary text-center font-medium">
            Click any of the 14 body regions to reveal internal anatomy • Drag to rotate
          </p>
        )}
      </div>
    </div>
  );
}
