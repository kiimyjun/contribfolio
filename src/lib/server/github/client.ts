import "server-only";
import { Octokit } from "octokit";
import { getGitHubToken } from "@/lib/server/env";

let client: Octokit | undefined;

export function getGitHubClient(): Octokit {
  client ??= new Octokit({
    auth: getGitHubToken(),
    userAgent: "contribfolio/0.1.0",
    request: { timeout: 10_000 },
    retry: { enabled: false },
    throttle: {
      onRateLimit: () => false,
      onSecondaryRateLimit: () => false,
    },
  });

  return client;
}
