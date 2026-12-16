import { Dashboard } from "@/components/dashboard";
import { Landing } from "@/components/landing";
import {
  GITHUB_USERNAME_ERROR,
  normalizeGitHubUsername,
} from "@/lib/github/username";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { user } = await searchParams;
  const input = Array.isArray(user) ? user[0] : user;
  if (!input?.trim()) return <Landing />;
  const username = normalizeGitHubUsername(input);
  if (!username)
    return <Landing error={GITHUB_USERNAME_ERROR} defaultValue={input} />;
  return <Dashboard key={username} username={username} />;
}
