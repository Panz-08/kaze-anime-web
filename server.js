import express from "express";
import dotenv from "dotenv";
import { resolveStream } from "./lib/stream.js";
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 5173);
const API_URL = (process.env.KAZE_API_URL || "http://localhost:3000").replace(/\/+$/, "");
const API_KEY = process.env.KAZE_API_KEY || "";

app.disable("x-powered-by");
app.use(express.static("public"));

// Ubah halaman embed server streaming menjadi URL media langsung.
app.get("/api/video-resolve", async (req, res) => {
  const target = typeof req.query.url === "string" ? req.query.url : "";
  if (!target) {
    return res.status(400).json({
      success: false,
      message: "Parameter url wajib diisi",
      error: { code: "BAD_REQUEST" }
    });
  }

  try {
    const media = await resolveStream(target);
    if (!media) {
      return res.status(422).json({
        success: false,
        embedUrl: target,
        message:
          "Server ini memakai player embed yang tidak bisa dibuka langsung. Coba server lain atau buka di tab baru.",
        error: { code: "EMBED_ONLY" }
      });
    }
    res.json({ success: true, data: media });
  } catch (error) {
    res.status(502).json({
      success: false,
      embedUrl: target,
      message: "Gagal mengambil URL video dari server streaming.",
      error: { code: "RESOLVE_ERROR", detail: error.message }
    });
  }
});

app.use("/api", async (req, res) => {
  try {
    const target = req.originalUrl === "/api/health"
      ? `${API_URL}/health`
      : `${API_URL}${req.originalUrl}`;
    const headers = { Accept: "application/json" };
    if (API_KEY) headers["x-api-key"] = API_KEY;
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      signal: AbortSignal.timeout(35000)
    });
    const body = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get("content-type") || "application/json");
    res.send(body);
  } catch (error) {
    res.status(502).json({
      success: false,
      message: "Tidak bisa menghubungi Kaze API. Periksa URL API dan koneksi server.",
      error: { code: "PROXY_ERROR" }
    });
  }
});

app.get("*", (_req, res) => res.sendFile(process.cwd() + "/public/index.html"));
app.listen(PORT, () => console.log(`Kaze Web berjalan di http://localhost:${PORT}`));