import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeGitHubUsername } from "../src/lib/github/username.ts";

test("accepts usernames and normalizes case, whitespace and a leading @", () => {
  for (const [input, expected] of [
    ["kiimyjun", "kiimyjun"],
    [" @KiimyJun ", "kiimyjun"],
    ["a", "a"],
    ["a-b-1", "a-b-1"],
    ["a".repeat(39), "a".repeat(39)],
  ]) {
    assert.equal(normalizeGitHubUsername(input), expected);
  }
});

test("rejects empty, malformed, oversized, URL and path inputs", () => {
  for (const input of [
    "",
    " ",
    "@",
    "@@user",
    "a".repeat(40),
    "-user",
    "user-",
    "user--name",
    "user_name",
    "user.name",
    "user name",
    "홍길동",
    "user/name",
    "../user",
    "https://github.com/user",
    "user?token=value",
    "user\nname",
  ]) {
    assert.equal(normalizeGitHubUsername(input), null, input);
  }
});
