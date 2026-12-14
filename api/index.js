// Vercel Function: proxy ke Kaze Anime API + resolver URL video.
// File ini menggantikan peran proxy Express saat web di-deploy ke Vercel.

import { resolveStream } from "../lib/stream.js";

const API_URL = (process.env.KAZE_API_URL || "").replace(/\/+$/, "");
const API_KEY = process.env.KAZE_API_KEY || "";

export default async function handler(req, res) {
  const requestUrl = new URL(req.url || "/", "http://localhost");
  const rawPath = req.query?.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === "string"
      ? rawPath.split("/").filter(Boolean)
      : [];

  let pathname;
  if (segments.length) {
    pathname = "/" + segments.join("/");
  } else {
    pathname = requestUrl.pathname;
    if (pathname === "/api/index") pathname = "/";
    else if (pathname.startsWith("/api/")) pathname = pathname.slice(4);
  }

  const params = new URLSearchParams(requestUrl.search);
  params.delete("path");
  const search = params.toString() ? `?${params.toString()}` : "";
  const queryUrl =
    params.get("url") ||
    (typeof req.query?.url === "string" ? req.query.url : "");

  // Resolver halaman embed menjadi file video langsung.
  if (pathname === "/video-resolve") {
    const target = queryUrl;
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
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).json({ success: true, data: media });
    } catch (error) {
      return res.status(502).json({
        success: false,
        embedUrl: target,
        message: "Gagal mengambil URL video dari server streaming.",
        error: { code: "RESOLVE_ERROR", detail: error.message }
      });
    }
  }

  if (!API_URL) {
    return res.status(500).json({
      success: false,
      message:
        "KAZE_API_URL belum diatur di Environment Variables Vercel.",
      error: { code: "CONFIG_ERROR" }
    });
  }

  try {
    const upstreamPath = pathname === "/health" ? "/health" : `/api${pathname}`;
    const target = `${API_URL}${upstreamPath}${search}`;
    const headers = { Accept: "application/json" };
    if (API_KEY) headers["x-api-key"] = API_KEY;

    const init = {
      method: req.method,
      headers,
      signal: AbortSignal.timeout(35000),
      redirect: "follow"
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body =
        typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
      headers["Content-Type"] = "application/json";
    }

    const upstream = await fetch(target, init);
    const body = Buffer.from(await upstream.arrayBuffer());

    res.status(upstream.status);
    res.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || "application/json"
    );
    res.setHeader("Cache-Control", "no-store");
    return res.send(body);
  } catch (error) {
    return res.status(502).json({
      success: false,
      message:
        "Tidak bisa menghubungi Kaze API. Periksa KAZE_API_URL dan koneksi server.",
      error: { code: "PROXY_ERROR", detail: error.message }
    });
  }
}
