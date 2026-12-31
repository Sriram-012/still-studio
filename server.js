import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createFalClient } from "@fal-ai/client";
import { dispatch } from "./studio.js";

const port = Number(process.env.PORT || 3000);
const client = process.env.FAL_KEY
  ? createFalClient({ credentials: process.env.FAL_KEY })
  : null;
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  webp: "image/webp",
  svg: "image/svg+xml",
};
createServer(async (req, res) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  const json = (status, body) =>
    res
      .writeHead(status, { "Content-Type": "application/json" })
      .end(JSON.stringify(body));
  const host = req.headers.host;
  if (!["localhost:" + port, "127.0.0.1:" + port].includes(host))
    return json(403, { error: "Use localhost." });
  if (req.method === "GET") {
    if (req.url === "/config") return json(200, { ready: !!client });
    const path = req.url === "/" ? "/index.html" : req.url;
    const type = types[path.split(".").pop()];
    if (type && /^\/[\w-]+\.\w+$/.test(path)) {
      const data = await readFile(
        new URL("./public" + path, import.meta.url),
      ).catch(() => null);
      if (data) return res.writeHead(200, { "Content-Type": type }).end(data);
    }
    return json(404, { error: "Not found" });
  }
  if (
    req.method !== "POST" ||
    req.url !== "/agent" ||
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"] !== "application/json"
  )
    return json(403, { error: "Invalid origin or format." });
  if (!client)
    return json(503, {
      error: "Add an AGENT key as FAL_KEY in .env and restart the server.",
    });
  try {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 15_000_000)
        return json(413, { error: "Upload a file under 10 MB." });
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    json(200, await dispatch(client, body));
  } catch (e) {
    const code = e.status || e.statusCode;
    const message = {
      400: "Check the prompt and reference file.",
      401: "Check your fal key.",
      403: "Check AGENT permissions.",
      402: "Check your fal credit balance.",
      429: "Rate limit reached. Wait a minute.",
    }[code];
    console.warn("Agent request failed", e.name, code);
    json(502, {
      error:
        message ||
        "Could not reach fal. Check your connection and fal activity before resending.",
    });
  }
}).listen(port, "127.0.0.1", () =>
  console.log("Still → http://127.0.0.1:" + port),
);
