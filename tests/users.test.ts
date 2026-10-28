import { describe, expect, test } from "bun:test";
import { createSessionToken, verifySessionToken } from "../apps/web/src/lib/server/auth";
import { hasUnsupportedUserFields, normalizeEmail, validateUserInput } from "../apps/web/src/lib/server/users";

// Sessions are signed with SESSION_SECRET only (no built-in fallback).
process.env.SESSION_SECRET ||= "test-session-secret-users";

describe("user administration validation", () => {
  test("normalizes email and accepts a valid editor account", () => {
    const result = validateUserInput({
      name: "  Editor Name  ",
      username: "editor_name",
      email: " EDITOR@EXAMPLE.COM ",
      password: "a secure password",
      confirmPassword: "a secure password",
    }, true);

    expect(result.errors).toEqual({});
    expect(result.values.name).toBe("Editor Name");
    expect(result.values.email).toBe("editor@example.com");
  });

  test("requires passwords on create and allows them to remain unchanged on edit", () => {
    const input = { name: "Editor", username: "editor", email: "editor@example.com", password: "", confirmPassword: "" };
    expect(validateUserInput(input, true).errors.password).toBeDefined();
    expect(validateUserInput(input, false).errors).toEqual({});
  });

  test("validates optional password confirmation and rejects privileged fields", () => {
    const result = validateUserInput({
      name: "Editor",
      username: "editor",
      email: "editor@example.com",
      password: "a secure password",
      confirmPassword: "different password",
    }, false);

    expect(result.errors.confirmPassword).toBe("Kedua password tidak sama.");
    expect(hasUnsupportedUserFields({ name: "Editor", role: "admin" })).toBe(true);
  });

  test("preserves the session version in signed tokens", () => {
    const token = createSessionToken({
      id: "usr_editor",
      name: "Editor",
      username: "editor",
      email: normalizeEmail("EDITOR@EXAMPLE.COM"),
      role: "editor",
      sessionVersion: 4,
    });

    expect(verifySessionToken(token)?.sessionVersion).toBe(4);
  });
});
