import L from "leaflet";

export * from "../services/mapsService";

export function createUserMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;inset:0;border-radius:9999px;background:rgba(34,211,238,0.35);border:1px solid rgba(34,211,238,0.75);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>
      <div style="position:relative;width:16px;height:16px;border-radius:9999px;background:#22D3EE;border:3px solid #ffffff;box-shadow:0 2px 10px rgba(34,211,238,0.75);"></div>
    </div>`,
  });
}

export function createHospitalPinHtml(selected: boolean, emoji = "🏥"): string {
  const fill = selected ? "#22D3EE" : "#FF4D4D";
  const scale = selected ? "scale(1.12)" : "scale(1)";
  return `
    <div style="position:relative;width:42px;height:42px;transform:${scale};transition:transform 0.2s ease;">
      <div style="
        width:42px;height:42px;
        background:${fill};
        border:3px solid white;
        border-radius:50% 50% 50% 0;
        transform:rotate(-45deg);
        box-shadow:0 10px 25px rgba(0,0,0,0.3);
      "></div>
      <span style="
        position:absolute;top:50%;left:50%;
        transform:translate(-50%,-62%);
        font-size:18px;
        pointer-events:none;
      ">${emoji}</span>
    </div>`;
}
