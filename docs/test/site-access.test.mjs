import { describe, expect, it } from "vite-plus/test";
import { comments } from "../server/comments.ts";
import authorizeConsole from "../server/console-authorize.ts";

const request = new Request("https://docs.example.test");
const subject = { kind: "page", id: "/guide/theming" };
const member = { id: "member", email: "hello@onmax.me", role: "console,comments-read" };

describe("Site Access page authorization", () => {
  it("checks each signed page role before granting team access", async () => {
    const gate = { site: "member" };
    const user = { ...member, role: "console,comments-write,comments-resolve,comments-delete" };
    for (const action of ["read", "write", "resolve", "delete"]) {
      expect(await comments.can({ user, action, subject }, gate)).toBe(true);
      expect(await comments.can({ user: member, action, subject }, gate)).toBe(action === "read");
    }
    const outsider = { ...member, email: "member@example.test" };
    expect(await comments.can({ user: outsider, action: "read", subject }, gate)).toBe(false);
  });

  it("does not trust an email or a role without Console admission", async () => {
    const user = { ...member, role: "guest,comments-write" };
    for (const target of [{ subject }, { thread: { subject } }, {}]) {
      expect(await comments.can({ user, action: "write", ...target }, { site: "guest" })).toBe(
        false,
      );
    }
    expect(await comments.can({ user: member, action: "read", subject })).toBe(false);
  });

  it("uses the GitHub login for app sessions", async () => {
    const user = { id: "git", login: "onmax", role: "user" };
    expect(await comments.can({ user, action: "delete", subject })).toBe(true);
    const outsider = { ...member, login: "visitor" };
    expect(await comments.can({ user: outsider, action: "read", subject })).toBe(false);
  });

  it("allows signed team and CLI calls and denies other callers", async () => {
    const rpc = { request, via: "console", key: "test" };
    expect(await authorizeConsole({ ...rpc, user: member })).toBe(true);
    const user = { ...member, email: "member@example.test" };
    expect(await authorizeConsole({ ...rpc, user })).toBe(false);
    expect(await authorizeConsole({ request, via: "cli", key: "test" })).toBe(true);
    expect(await authorizeConsole({ request, via: "agent", user: member })).toBe(false);
    expect(await authorizeConsole({ request })).toBe(import.meta.dev === true);
  });
});
