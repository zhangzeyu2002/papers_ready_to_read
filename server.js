const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = 8732;
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === "/api/metadata" && req.method === "GET") {
      const paperUrl = url.searchParams.get("url");
      const payload = await getMetadataForUrl(paperUrl);
      writeJson(res, payload.ok ? 200 : 200, payload);
      return;
    }

    serveStatic(url.pathname, res);
  } catch (error) {
    writeJson(res, 500, {
      ok: false,
      message: error.message || "服务器内部错误。"
    });
  }
});

server.listen(PORT, () => {
  console.log(`Paper list server running at http://localhost:${PORT}`);
});

function serveStatic(requestPath, res) {
  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.join(ROOT, path.normalize(safePath).replace(/^(\.\.[\\/])+/, ""));

  if (!filePath.startsWith(ROOT)) {
    writeJson(res, 403, { ok: false, message: "Forbidden" });
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      writeJson(res, 404, { ok: false, message: "Not found" });
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
}

async function getMetadataForUrl(paperUrl) {
  if (!paperUrl) {
    return { ok: false, message: "缺少论文链接。", metadata: emptyMetadata() };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(paperUrl);
  } catch {
    return { ok: false, message: "链接格式无效。", metadata: emptyMetadata() };
  }

  const arxivId = extractArxivId(parsedUrl);
  const doi = extractDoi(paperUrl, parsedUrl);

  const sourcesTried = [];
  let metadata = emptyMetadata();

  if (arxivId) {
    const arxivMeta = await trySource("arXiv", () => fetchArxivMetadata(arxivId));
    sourcesTried.push(arxivMeta.statusLine);
    metadata = mergeMetadata(metadata, arxivMeta.metadata, "arXiv");

    const semanticMeta = await trySource("Semantic Scholar", () => fetchSemanticScholarMetadata(`ARXIV:${arxivId}`));
    sourcesTried.push(semanticMeta.statusLine);
    metadata = mergeMetadata(metadata, semanticMeta.metadata, "Semantic Scholar");
  }

  if (doi) {
    const crossrefMeta = await trySource("Crossref", () => fetchCrossrefMetadata(doi));
    sourcesTried.push(crossrefMeta.statusLine);
    metadata = mergeMetadata(metadata, crossrefMeta.metadata, "Crossref");

    const semanticMeta = await trySource("Semantic Scholar", () => fetchSemanticScholarMetadata(`DOI:${doi}`));
    sourcesTried.push(semanticMeta.statusLine);
    metadata = mergeMetadata(metadata, semanticMeta.metadata, "Semantic Scholar");
  }

  if (!doi && !arxivId) {
    metadata.primarySource = new URL(paperUrl).hostname.replace(/^www\./, "");
  }

  if (!metadata.title) {
    metadata.title = inferTitleFromUrl(parsedUrl);
  }

  const suggestedTags = [];
  if (arxivId) {
    suggestedTags.push("arXiv");
  }
  if (doi) {
    suggestedTags.push("DOI");
  }
  if (parsedUrl.pathname.endsWith(".pdf")) {
    suggestedTags.push("PDF");
  }
  metadata.suggestedTags = Array.from(new Set([...(metadata.suggestedTags || []), ...suggestedTags]));
  metadata.sourceLabel = metadata.sourceTrail.length ? metadata.sourceTrail.join(" + ") : "未命中外部元数据";

  const hasCore = Boolean(metadata.title || metadata.authors || metadata.abstract);
  return {
    ok: hasCore,
    message: hasCore
      ? `抓取完成：${metadata.sourceLabel}`
      : `没有抓到完整元数据，已保留链接推断结果。${sourcesTried.length ? ` 尝试记录：${sourcesTried.join("；")}` : ""}`,
    metadata
  };
}

function emptyMetadata() {
  return {
    title: "",
    authors: "",
    year: "",
    abstract: "",
    primarySource: "Link",
    sourceLabel: "",
    suggestedTags: [],
    sourceTrail: []
  };
}

async function trySource(name, task) {
  try {
    const metadata = await task();
    if (!metadata) {
      return { metadata: null, statusLine: `${name}: empty` };
    }
    return { metadata, statusLine: `${name}: ok` };
  } catch (error) {
    return { metadata: null, statusLine: `${name}: ${error.message}` };
  }
}

function mergeMetadata(base, incoming, sourceName) {
  if (!incoming) {
    return base;
  }

  const merged = { ...base };
  merged.title = pickBetter(base.title, incoming.title);
  merged.authors = pickBetter(base.authors, incoming.authors);
  merged.year = pickBetter(base.year, incoming.year);
  merged.abstract = pickBetter(base.abstract, incoming.abstract);
  merged.primarySource = pickBetter(base.primarySource, incoming.primarySource);
  merged.suggestedTags = Array.from(new Set([...(base.suggestedTags || []), ...(incoming.suggestedTags || [])]));
  merged.sourceTrail = Array.from(new Set([...(base.sourceTrail || []), sourceName]));
  return merged;
}

function pickBetter(currentValue, nextValue) {
  return String(nextValue || "").trim() || String(currentValue || "").trim();
}

async function fetchArxivMetadata(arxivId) {
  const response = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const xml = await response.text();
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/i);
  if (!entryMatch) {
    throw new Error("not found");
  }

  const entry = entryMatch[1];
  const title = normalizeWhitespace(stripXmlTagValue(entry, "title"));
  const summary = normalizeWhitespace(stripXmlTagValue(entry, "summary"));
  const published = stripXmlTagValue(entry, "published");
  const authors = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/gi))
    .map((match) => decodeXml(match[1]))
    .join(", ");

  return {
    title,
    authors,
    year: published ? String(new Date(published).getFullYear()) : "",
    abstract: summary,
    primarySource: "arXiv",
    suggestedTags: ["arXiv"]
  };
}

async function fetchCrossrefMetadata(doi) {
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    headers: {
      "User-Agent": "papers-ready-to-read/1.0 (metadata fetcher)"
    }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const work = data?.message;
  if (!work) {
    throw new Error("not found");
  }

  const title = Array.isArray(work.title) ? work.title[0] || "" : "";
  const authors = Array.isArray(work.author)
    ? work.author
        .map((author) => [author.given, author.family].filter(Boolean).join(" ").trim())
        .filter(Boolean)
        .join(", ")
    : "";

  const abstract = work.abstract ? normalizeWhitespace(stripJats(work.abstract)) : "";
  const year =
    work.issued?.["date-parts"]?.[0]?.[0] ||
    work.published?.["date-parts"]?.[0]?.[0] ||
    work.created?.["date-parts"]?.[0]?.[0] ||
    "";

  return {
    title: normalizeWhitespace(title),
    authors,
    year: String(year || ""),
    abstract,
    primarySource: "Crossref",
    suggestedTags: ["DOI"]
  };
}

async function fetchSemanticScholarMetadata(paperId) {
  const fields = ["title", "abstract", "year", "authors", "externalIds"].join(",");
  const response = await fetch(`https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}?fields=${fields}`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data) {
    throw new Error("not found");
  }

  const authors = Array.isArray(data.authors)
    ? data.authors.map((author) => author.name).filter(Boolean).join(", ")
    : "";

  const tags = [];
  if (data.externalIds?.ArXiv) {
    tags.push("arXiv");
  }
  if (data.externalIds?.DOI) {
    tags.push("DOI");
  }

  return {
    title: normalizeWhitespace(data.title || ""),
    authors,
    year: String(data.year || ""),
    abstract: normalizeWhitespace(data.abstract || ""),
    primarySource: "Semantic Scholar",
    suggestedTags: tags
  };
}

function extractArxivId(parsedUrl) {
  const host = parsedUrl.hostname.replace(/^www\./, "");
  if (!host.includes("arxiv.org")) {
    return "";
  }

  const match = parsedUrl.pathname.match(/\/(?:abs|pdf)\/([^/]+?)(?:\.pdf)?$/i);
  return match ? match[1] : "";
}

function extractDoi(rawUrl, parsedUrl) {
  const doiUrlMatch = parsedUrl.hostname.includes("doi.org")
    ? parsedUrl.pathname.replace(/^\/+/, "")
    : "";
  if (doiUrlMatch) {
    return doiUrlMatch;
  }

  const decoded = decodeURIComponent(rawUrl);
  const match = decoded.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
  return match ? match[0].replace(/[)>.,;]+$/, "") : "";
}

function stripXmlTagValue(xml, tagName) {
  const match = xml.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function stripJats(value) {
  return decodeXml(value.replace(/<[^>]+>/g, " "));
}

function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
}

function normalizeWhitespace(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function inferTitleFromUrl(parsedUrl) {
  const slug = parsedUrl.pathname.split("/").filter(Boolean).pop() || parsedUrl.hostname;
  return decodeURIComponent(slug).replace(/[-_]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function writeJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}
