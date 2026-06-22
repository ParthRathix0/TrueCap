import { useEffect, useState } from "react";
import { getSettings, setSettings, type Settings } from "../lib/storage.js";

export function Options() {
  const [settings, setLocal] = useState<Settings>({ apiBase: "", webBase: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void getSettings().then(setLocal);
  }, []);

  async function save() {
    await setSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <div style={{ maxWidth: 480, margin: "48px auto", fontFamily: "ui-sans-serif, system-ui", color: "#0b0f0e" }}>
      <h1 style={{ fontSize: 20 }}>TrueCap settings</h1>

      <label style={labelStyle}>Backend API base</label>
      <input
        style={inputStyle}
        value={settings.apiBase}
        onChange={(e) => setLocal({ ...settings, apiBase: e.target.value })}
        placeholder="http://localhost:8080"
      />

      <label style={labelStyle}>Web app base (receipt links)</label>
      <input
        style={inputStyle}
        value={settings.webBase}
        onChange={(e) => setLocal({ ...settings, webBase: e.target.value })}
        placeholder="http://localhost:3000"
      />

      <button onClick={save} style={btnStyle}>Save</button>
      {saved && <span style={{ marginLeft: 10, color: "#0f766e", fontSize: 13 }}>Saved ✓</span>}

      <p style={{ marginTop: 24, fontSize: 12, color: "#6b7280", lineHeight: 1.5 }}>
        Captures are signed by an Ed25519 key generated on this device and stored in the extension
        sandbox. This proves a TrueCap extension captured the bytes from a live page — it is not a
        hardware root of trust.
      </p>
    </div>
  );
}

const labelStyle = { display: "block", marginTop: 16, marginBottom: 4, fontSize: 12, fontWeight: 600 } as const;
const inputStyle = {
  width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #d6d3d1", fontSize: 13,
} as const;
const btnStyle = {
  marginTop: 20, padding: "8px 16px", border: "none", borderRadius: 8, background: "#0b0f0e",
  color: "white", fontSize: 13, fontWeight: 600, cursor: "pointer",
} as const;
