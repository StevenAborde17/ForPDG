const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");

const root = __dirname;
const port = Number(process.env.PORT || 8000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const files = new Map([
  ["/", ["public/splashindex.html", "text/html; charset=utf-8"]],
  ["/splashindex", ["public/splashindex.html", "text/html; charset=utf-8"]],
  ["/splashindex.html", ["public/splashindex.html", "text/html; charset=utf-8"]],
  ["/public", ["public/splashindex.html", "text/html; charset=utf-8"]],
  ["/public/", ["public/splashindex.html", "text/html; charset=utf-8"]],
  ["/mainpage", ["public/mainpage.html", "text/html; charset=utf-8"]],
  ["/mainpage.html", ["public/mainpage.html", "text/html; charset=utf-8"]],
  ["/smainpage.html", ["public/mainpage.html", "text/html; charset=utf-8"]],
  ["/main", ["public/main.html", "text/html; charset=utf-8"]],
  ["/library", ["public/main.html", "text/html; charset=utf-8"]],
  ["/library/", ["public/main.html", "text/html; charset=utf-8"]],
  ["/main.html", ["public/main.html", "text/html; charset=utf-8"]],
  ["/acad", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/academy", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/acad.html", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/academy.html", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/main-vods", ["public/main.html", "text/html; charset=utf-8"]],
  ["/main-vods/", ["public/main.html", "text/html; charset=utf-8"]],
  ["/academy-vods", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/academy-vods/", ["public/acad.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/config.js", ["config.js", "text/javascript; charset=utf-8"]],
  ["/auth.js", ["auth.js", "text/javascript; charset=utf-8"]],
  ["/dashboard.js", ["dashboard.js", "text/javascript; charset=utf-8"]],
  ["/client.js", ["client.js", "text/javascript; charset=utf-8"]],
  ["/page-transition.js", ["page-transition.js", "text/javascript; charset=utf-8"]],
  ["/pdg-logo.svg", ["pdg-logo.svg", "image/svg+xml"]],
  ["/pdg-logo.jpg", ["pdg-logo.jpg", "image/jpeg"]],
]);

const server = http.createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }

  let requestUrl;
  try {
    requestUrl = new URL(request.url, "http://localhost");
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  const pathname = requestUrl.pathname;
  const redirects = new Map([
    ["/splashindex.html", "/"],
    ["/mainpage.html", "/mainpage"],
    ["/smainpage.html", "/mainpage"],
    ["/main.html", "/main"],
    ["/acad.html", "/acad"],
    ["/academy.html", "/acad"],
  ]);
  const redirect = redirects.get(pathname);
  if (redirect) {
    response.writeHead(308, { Location: `${redirect}${requestUrl.search}` });
    response.end();
    return;
  }

  const file = files.get(pathname);
  if (!file) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  try {
    const body = await fs.readFile(path.join(root, file[0]));
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": file[1],
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    console.error(`Could not serve ${file[0]}:`, error);
    response.writeHead(500);
    response.end("Internal server error");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`PDG Scrim VODs is running at http://localhost:${port}/`);
});
