// Helper untuk mengubah URL halaman embed (desustream, filedon, dll.) menjadi
// URL media langsung (mp4/m3u8). Dipakai oleh server Express dan Vercel Function.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const PRIVATE_HOSTS = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|::1|\[::1\])/i;

function isPrivateIpv4(host) {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function assertSafeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("URL tidak valid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Hanya URL http/https yang diizinkan");
  }
  const host = url.hostname.toLowerCase();
  if (PRIVATE_HOSTS.test(host) || isPrivateIpv4(host)) {
    throw new Error("URL internal tidak diizinkan");
  }
  return url;
}

function absolutize(candidate, base) {
  let value = candidate.trim().replace(/&amp;/g, "&");
  if (value.startsWith("//")) value = "https:" + value;
  try {
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

/**
 * Cari URL media langsung dari HTML halaman embed.
 * @param {string} html
 * @param {string} baseUrl
 * @returns {{url: string, kind: "hls"|"video"}|null}
 */
function decodeEntities(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function toMedia(candidate, base) {
  const url = absolutize(candidate, base);
  if (!url) return null;
  if (/[&]quot;|\\"/.test(url)) return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  // Nama file harus benar-benar ada: "/video.mp4", bukan "/.mp4".
  const file = parsed.pathname.split("/").pop() || "";
  if (!/^[^./][^/]*\.(mp4|m3u8)$/i.test(file)) return null;

  return {
    url,
    kind: /\.m3u8$/i.test(file) ? "hls" : "video"
  };
}

export function extractMediaUrl(html, baseUrl) {
  // Banyak player menulis "https:\/\/..." di dalam JSON/JS.
  const text = decodeEntities(html.replace(/\\\//g, "/"));

  // Karakter pembatas JSON (koma, kurung kurawal) ikut dipisah supaya satu
  // kecocokan tidak "menelan" seluruh objek sampai ke nama file .mp4 lain.
  const patterns = [
    /https?:\/\/[^\s"'<>\\,{}]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\,{}]*)?/gi,
    /(?:https?:)?\/\/[^\s"'<>\\,{}]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\,{}]*)?/gi
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const media = toMedia(match[0], baseUrl);
      if (media) return media;
    }
  }

  // Player berbasis <source src="..."> atau video src yang relatif.
  const srcMatch = text.match(/<(?:source|video)[^>]+src=["']([^"']+)["']/i);
  if (srcMatch) {
    const media = toMedia(srcMatch[1], baseUrl);
    if (media) return media;
  }

  return null;
}

/**
 * Ambil halaman embed lalu ekstrak URL media langsung.
 * @param {string} embedUrl
 * @returns {Promise<{url: string, kind: "hls"|"video"}|null>}
 */
export async function resolveStream(embedUrl) {
  const safe = assertSafeUrl(embedUrl);

  // Jangan fetch file media besar hanya untuk mendeteksi tipenya.
  if (/\.(mp4|m3u8)(\?|$)/i.test(safe.pathname)) {
    return {
      url: safe.toString(),
      kind: /\.m3u8(\?|$)/i.test(safe.pathname) ? "hls" : "video"
    };
  }

  const response = await fetch(safe, {
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent": UA,
      Accept: "text/html,application/xhtml+xml,video/*;q=0.9,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      Referer: `${safe.protocol}//${safe.host}/`
    }
  });

  const contentType = (response.headers.get("content-type") || "").toLowerCase();

  // Sebagian server langsung mengembalikan file video.
  if (contentType.startsWith("video/") || contentType.includes("mpegurl")) {
    return {
      url: response.url || safe.toString(),
      kind: contentType.includes("mpegurl") ? "hls" : "video"
    };
  }

  if (!response.ok) return null;

  const html = await response.text();
  return extractMediaUrl(html, response.url || safe.toString());
}
