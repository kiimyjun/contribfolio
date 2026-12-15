export const GITHUB_USERNAME_ERROR =
  "영문, 숫자, 하이픈으로 된 GitHub 사용자명을 입력해주세요. 하이픈은 연속해서 쓰거나 처음과 끝에 넣을 수 없어요. (최대 39자)";

export function normalizeGitHubUsername(input: string): string | null {
  const username = input.trim().replace(/^@/, "").toLowerCase();

  if (
    !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/.test(username) ||
    username.includes("--")
  ) {
    return null;
  }

  return username;
}
