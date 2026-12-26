import { z } from "zod";
const nonEmpty = (length: number) => z.string().trim().min(1).max(length);
export const inputText = nonEmpty(12000);
export const skillSchema = z
  .object({ name: nonEmpty(80), text: nonEmpty(12000) })
  .strict();
export const specSchema = z
  .object({
    format: z.literal("runfledge/v1"),
    name: nonEmpty(80),
    description: z.string().max(240),
    mode: z.enum(["local", "model"]),
    instructions: nonEmpty(12000),
    source: nonEmpty(16000),
    skills: z.array(skillSchema).max(6),
    tests: z
      .array(z.object({ input: inputText, contains: nonEmpty(1000) }).strict())
      .max(10),
    tool: z
      .string()
      .regex(/^[\w.-]{1,100}$/)
      .nullable(),
  })
  .strict();
export type Spec = z.infer<typeof specSchema>;
export type Agent = {
  id: string;
  revision: number;
  active: number | null;
  spec: Spec;
};
export type Release = {
  version: number;
  spec: Spec;
  created: string;
  model: string | null;
};
export type Run = {
  id: string;
  agent: string;
  name: string;
  version: number | null;
  input: string;
  status: "queued" | "running" | "passed" | "failed" | "completed";
  output: string;
  events: string[];
  expected: string | null;
  created: string;
  model: string | null;
};
export const initial: Spec = {
  format: "runfledge/v1",
  name: "Untitled agent",
  description: "",
  mode: "local",
  instructions: "Transform the input and return plain text.",
  source:
    "function transform(input: string): string {\n  return input.trim()\n}",
  skills: [],
  tests: [],
  tool: null,
};
