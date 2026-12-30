import type { LoginNotice } from "@/components/account-menu";
import { Dashboard } from "@/components/dashboard";
import { Landing } from "@/components/landing";
import {
  GITHUB_USERNAME_ERROR,
  normalizeGitHubUsername,
} from "@/lib/github/username";
import { getAuthConfig } from "@/lib/server/auth/config";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { user, auth } = await searchParams;
  const login = {
    loginEnabled: getAuthConfig() !== null,
    loginNotice: ["denied", "failed"].includes(String(auth))
      ? (auth as LoginNotice)
      : undefined,
  };
  const input = Array.isArray(user) ? user[0] : user;
  if (!input?.trim()) return <Landing {...login} />;
  const username = normalizeGitHubUsername(input);
  if (!username)
    return (
      <Landing error={GITHUB_USERNAME_ERROR} defaultValue={input} {...login} />
    );
  return <Dashboard key={username} username={username} {...login} />;
}
