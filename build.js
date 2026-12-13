const fs = require("node:fs/promises");
const path = require("node:path");

const root = __dirname;
const output = path.join(root, "dist");
const publicDirectory = path.join(root, "public");
const staticFiles = [
  "auth.js",
  "client.js",
  "config.js",
  "dashboard.js",
  "page-transition.js",
  "pdg-logo.jpg",
  "pdg-logo.svg",
  "styles.css",
];

async function build() {
  await fs.rm(output, { recursive: true, force: true });
  await fs.mkdir(output, { recursive: true });

  const pages = await fs.readdir(publicDirectory);
  for (const page of pages.filter((file) => file.endsWith(".html"))) {
    await fs.copyFile(path.join(publicDirectory, page), path.join(output, page));
  }
  await fs.copyFile(
    path.join(publicDirectory, "splashindex.html"),
    path.join(output, "index.html"),
  );

  for (const file of staticFiles) {
    await fs.copyFile(path.join(root, file), path.join(output, file));
  }

  console.log(`Built ${pages.filter((file) => file.endsWith(".html")).length} pages into dist.`);
}

build().catch((error) => {
  console.error("Could not build the Vercel static site:", error);
  process.exitCode = 1;
});
