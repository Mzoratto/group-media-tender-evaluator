import { describe, expect, it } from "vitest";
import { withVerifiedSsl } from "./ssl";

describe("withVerifiedSsl", () => {
  it("pins sslmode=require to verify-full and keeps other parameters", () => {
    expect(withVerifiedSsl("postgresql://u:p@h/db?sslmode=require&channel_binding=require")).toBe(
      "postgresql://u:p@h/db?sslmode=verify-full&channel_binding=require",
    );
  });

  it("leaves verify-full and strings without sslmode unchanged", () => {
    expect(withVerifiedSsl("postgresql://h/db?sslmode=verify-full")).toBe("postgresql://h/db?sslmode=verify-full");
    expect(withVerifiedSsl("postgresql://h/db")).toBe("postgresql://h/db");
  });
});
