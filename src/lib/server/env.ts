import "server-only";

export function getGitHubToken(): string | undefined {
  return process.env.GITHUB_TOKEN?.trim() || undefined;
}
