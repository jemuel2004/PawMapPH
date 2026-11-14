import { z } from "zod";
import { email, optionalPhone, password, requiredText } from "@pawmap/shared/validation";

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

export const registerSchema = z
  .object({
    fullName: requiredText("Full name", 120, 2),
    email,
    phone: optionalPhone("Mobile number"),
    password,
    confirm: z.string(),
    agree: z.literal("on", { error: "Please accept the privacy notice to continue" }),
    next: z.string().optional(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
