import { useEffect, useState } from "react";
import { getReceipts, getSettings, type Receipt } from "../lib/storage.js";

const ink = "#0b0f0e";
const seal = "#0f766e";

export function Popup() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [webBase, setWebBase] = useState("http://localhost:3000");
  const [status, setStatus] = useState<"idle" | "capturing" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);

  async function refresh() {
    setReceipts(await getReceipts());
    setWebBase((await getSettings()).webBase);
  }
  useEffect(() => {
    void refresh();
  }, []);

  async function capture() {
    setStatus("capturing");
    setErr(null);
    const resp = await chrome.runtime.sendMessage({ type: "capture-tab" });
    if (resp?.ok) {
      await refresh();
      setStatus("idle");
    } else {
      setErr(resp?.error ?? "capture failed");
      setStatus("error");
    }
  }

  return (
    <div style={{ width: 320, padding: 16, fontFamily: "ui-sans-serif, system-ui", color: ink, background: "#fafaf9" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <span style={{ width: 10, height: 10, borderRadius: 99, background: seal, display: "inline-block" }} />
        <strong style={{ fontSize: 15, letterSpacing: -0.2 }}>TrueCap</strong>
      </div>
      <p style={{ margin: "0 0 12px", fontSize: 11, color: "#6b7280" }}>
        Cryptographic receipts for what you capture.
      </p>

      <button
        onClick={capture}
        disabled={status === "capturing"}
        style={{
          width: "100%", padding: "10px 12px", border: "none", borderRadius: 10,
          background: ink, color: "white", fontSize: 13, fontWeight: 600,
          cursor: status === "capturing" ? "default" : "pointer", opacity: status === "capturing" ? 0.6 : 1,
        }}
      >
        {status === "capturing" ? "Capturing…" : "Capture this tab"}
      </button>

      {err && <p style={{ color: "#b91c1c", fontSize: 11, marginTop: 8 }}>{err}</p>}

      <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 1, color: "#9ca3af", margin: "16px 0 6px" }}>
        Recent
      </p>
      {receipts.length === 0 && <p style={{ fontSize: 12, color: "#9ca3af" }}>No captures yet.</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {receipts.map((r) => (
          <a
            key={r.id}
            href={`${webBase}/verify/${r.id}`}
            target="_blank"
            rel="noreferrer"
            style={{
              display: "block", padding: "8px 10px", borderRadius: 8, textDecoration: "none",
              background: "white", border: "1px solid #e7e5e4", color: ink,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{tierLabel(r)}</span>
              <span style={{ fontSize: 10, color: "#9ca3af" }}>{new Date(r.capturedAt).toLocaleTimeString()}</span>
            </div>
            <div style={{ fontSize: 11, color: "#6b7280", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {r.title || r.url}
            </div>
          </a>
        ))}
      </div>

      <a
        href="#"
        onClick={(e) => {
          e.preventDefault();
          chrome.runtime.openOptionsPage();
        }}
        style={{ display: "inline-block", marginTop: 14, fontSize: 11, color: seal }}
      >
        Settings
      </a>
    </div>
  );
}

function tierLabel(r: Receipt): string {
  if (r.tier === "native" && r.attested) return "native ✓";
  return r.tier;
}
