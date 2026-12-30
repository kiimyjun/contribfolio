import "server-only";

export type AuthConfig = {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  installUrl: string;
};

/**
 * GitHub App settings, or null when any of them is missing or unusable. Every
 * public feature works without them, so this never throws.
 */
export function getAuthConfig(
  env: Record<string, string | undefined> = process.env,
): AuthConfig | null {
  const clientId = env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_APP_CLIENT_SECRET?.trim();
  const slug = env.GITHUB_APP_SLUG?.trim();
  const sessionSecret = env.SESSION_SECRET?.trim();
  if (
    !clientId ||
    !clientSecret ||
    !slug ||
    !/^[a-z\d][a-z\d-]*$/i.test(slug) ||
    !sessionSecret ||
    sessionSecret.length < 32
  )
    return null;
  return {
    clientId,
    clientSecret,
    sessionSecret,
    installUrl: `https://github.com/apps/${slug}/installations/new`,
  };
}
