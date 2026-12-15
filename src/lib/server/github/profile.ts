import "server-only";
import { unstable_cache } from "next/cache";
import { getGitHubClient } from "@/lib/server/github/client";
import { loadPublicProfile } from "@/lib/server/github/profile-service";

export const getPublicGitHubProfile = unstable_cache(
  async (username: string) =>
    loadPublicProfile(username, (options) =>
      getGitHubClient().rest.users.getByUsername(options),
    ),
  ["github-public-profile-v1"],
  { revalidate: 300 },
);
