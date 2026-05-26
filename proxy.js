/**
 * proxy.js — Proxy local para a API RemessaTCEPE
 * Resolve CORS + SSL inválido + encoding ISO-8859-1
 */

const http    = require("http");
const https   = require("https");
const url     = require("url");
const fs      = require("fs");
const path    = require("path");
const buffer  = require("buffer");

const PORT       = 3000;
const TCEPE_BASE = "https://sistemas.tcepe.tc.br:443/DadosAbertos";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css":  "text/css",
  ".js":   "application/javascript",
  ".json": "application/json; charset=utf-8",
  ".png":  "image/png",
  ".ico":  "image/x-icon",
};

function proxyTCEPE(entidade, query, res) {
  const qs = Object.keys(query).length
    ? "?" + new URLSearchParams(query).toString()
    : "";
  const targetUrl = `${TCEPE_BASE}/${entidade}!json${qs}`;
  console.log(`[PROXY] → ${targetUrl}`);

  const opts = url.parse(targetUrl);
  opts.rejectUnauthorized = false;
  opts.headers = { Accept: "application/json, text/plain, */*" };

  const req = https.get(opts, (proxyRes) => {
    // Coleta chunks como buffers brutos (sem encoding)
    const chunks = [];
    proxyRes.on("data", chunk => chunks.push(chunk));
    proxyRes.on("end", () => {
      const raw = Buffer.concat(chunks);

      // A API retorna ISO-8859-1 — converte para UTF-8
      let body;
      try {
        body = new TextDecoder("iso-8859-1").decode(raw);
      } catch (e) {
        body = raw.toString("latin1");
      }

      console.log(`[PROXY] ← ${proxyRes.statusCode} | ${body.slice(0, 300)}`);

      res.writeHead(proxyRes.statusCode, {
        "Content-Type":                "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(body);
    });
  });

  req.on("error", (e) => {
    console.error("[PROXY ERROR]", e.message);
    res.writeHead(502, {
      "Content-Type":                "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ erro: e.message }));
  });
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);

  // ── /debug ───────────────────────────────────────────────────────────────
  if (parsed.pathname === "/debug") {
    const entidade = parsed.query.e || "Remessa_Obra";
    const query = Object.assign({}, parsed.query);
    delete query.e;
    const qs = Object.keys(query).length
      ? "?" + new URLSearchParams(query).toString() : "";
    const targetUrl = `${TCEPE_BASE}/${entidade}!json${qs}`;

    const opts = url.parse(targetUrl);
    opts.rejectUnauthorized = false;
    opts.headers = { Accept: "application/json, text/plain, */*" };

    https.get(opts, (proxyRes) => {
      const chunks = [];
      proxyRes.on("data", c => chunks.push(c));
      proxyRes.on("end", () => {
        const raw  = Buffer.concat(chunks);
        const body = new TextDecoder("iso-8859-1").decode(raw);
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(`URL: ${targetUrl}\nStatus: ${proxyRes.statusCode}\n\n${body}`);
      });
    }).on("error", e => { res.writeHead(500); res.end("Erro: " + e.message); });
    return;
  }

  // ── /api/<Entidade> ──────────────────────────────────────────────────────
  if (parsed.pathname.startsWith("/api/")) {
    const entidade = parsed.pathname.replace("/api/", "");
    const query = Object.assign({}, parsed.query);
    delete query.formato;
    proxyTCEPE(entidade, query, res);
    return;
  }

  // ── Arquivos estáticos ───────────────────────────────────────────────────
  let filePath = "." + parsed.pathname;
  if (filePath === "./") filePath = "./index.html";

  const ext         = path.extname(filePath);
  const contentType = MIME[ext] || "text/plain; charset=utf-8";

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end("404: " + filePath); return; }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n✅  http://localhost:${PORT}`);
  console.log(`🔍  Debug: http://localhost:${PORT}/debug?e=Remessa_Obra\n`);
});
