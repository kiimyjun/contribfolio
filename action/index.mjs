import { registerHooks } from "node:module";
import { appendFile } from "node:fs/promises";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/"))
      return nextResolve(
        new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href,
        context,
      );
    return nextResolve(specifier, context);
  },
});

try {
  const { generateCards } = await import("./generate.mjs");
  const files = await generateCards({
    username: process.env.CONTRIBFOLIO_USERNAME,
    config: process.env.CONTRIBFOLIO_CONFIG,
    token: process.env.GITHUB_TOKEN,
    workspace: process.env.GITHUB_WORKSPACE || process.cwd(),
    outputDirectory:
      process.env.CONTRIBFOLIO_OUTPUT_DIRECTORY || "profile-contribfolio",
  });
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `files=${JSON.stringify(files)}\n`,
    );
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `Generated ${files.length} SVG files with contribfolio.\n`,
    );
  console.log(`Generated ${files.length} SVG files.`);
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Card generation failed.",
  );
  process.exitCode = 1;
}
