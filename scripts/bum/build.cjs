const V = "D:/CLAUDE CODE/video-tools/boomart-videos/node_modules";
const esbuild = require(V + "/esbuild");
esbuild.build({
  entryPoints: [process.argv[2] || "anim-bum.tsx"], bundle: true, platform: "node", format: "esm", outfile: (process.argv[2] || "anim-bum.tsx").replace(".tsx", ".mjs"),
  jsx: "automatic", nodePaths: [V], logLevel: "warning",
  alias: { "@remotion/google-fonts/BarlowCondensed": "./fonts-shim.js", "@remotion/google-fonts/Inter": "./fonts-shim.js" },
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" },
}).then(() => console.log("bundle ok")).catch((e) => { console.error(e.message); process.exit(1); });
