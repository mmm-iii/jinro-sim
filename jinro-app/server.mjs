import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)));
const port = readPort();

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"]
]);

createServer(async (request, response) => {
  try {
    const filePath = await resolveRequestPath(request.url || "/");
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      respond(response, 404, "Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes.get(path.extname(filePath)) || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    createReadStream(filePath).pipe(response);
  } catch (error) {
    respond(response, error.statusCode || 500, error.statusCode === 404 ? "Not found" : "Server error");
  }
}).listen(port, "127.0.0.1");

async function resolveRequestPath(rawUrl) {
  const url = new URL(rawUrl, `http://127.0.0.1:${port}`);
  const requested = decodeURIComponent(url.pathname).replace(/^[/\\]+/, "");
  let filePath = path.resolve(root, requested || "index.html");

  if (!filePath.startsWith(`${root}${path.sep}`) && filePath !== root) {
    const error = new Error("Forbidden");
    error.statusCode = 403;
    throw error;
  }

  try {
    const fileStat = await stat(filePath);
    if (fileStat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    return filePath;
  } catch {
    const error = new Error("Not found");
    error.statusCode = 404;
    throw error;
  }
}

function respond(response, statusCode, text) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(text);
}

function readPort() {
  const portIndex = process.argv.indexOf("--port");
  const value = portIndex >= 0 ? Number(process.argv[portIndex + 1]) : 18282;
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : 18282;
}
