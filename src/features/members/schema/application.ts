import { z } from "zod";

export const artistApplicationSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  portfolioUrl: z.string().trim().max(500).url().refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }, "Use a public HTTPS portfolio link."),
  statement: z.string().trim().min(80).max(2000),
});

export const artistDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(3).max(1000),
});

export const artistAccessStateSchema = z.object({
  state: z.enum(["active", "suspended", "revoked"]),
  reason: z.string().trim().min(3).max(1000),
});
