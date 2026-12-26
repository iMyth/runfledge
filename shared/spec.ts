import { z } from "zod";
// Avoid probing eval in browsers with a strict Content Security Policy.
if (typeof window !== "undefined") z.config({ jitless: true });
const nonEmpty = (length: number) => z.string().trim().min(1).max(length);
const maxInput = 12000;
export const inputText = nonEmpty(maxInput);
// Tests can exercise an empty string and whitespace-sensitive transforms.
// Do not trim fixtures or weaken validation for chat messages and goals.
const testCase = z
  .object({
    input: z.string().max(maxInput),
    contains: nonEmpty(1000),
  })
  .strict();
export const skillSchema = z
  .object({ name: nonEmpty(80), text: nonEmpty(12000) })
  .strict();
export const resourceSchema = skillSchema.extend({
  kind: z.enum(["skill", "knowledge", "prompt", "mcp"]),
});
export const specSchema = z
  .object({
    format: z.literal("runfledge/v1"),
    name: nonEmpty(80),
    description: z.string().max(240),
    mode: z.enum(["local", "model"]),
    instructions: nonEmpty(12000),
    source: nonEmpty(16000),
    skills: z.array(skillSchema).max(6),
    context: z.array(resourceSchema).max(8).optional(),
    tests: z.array(testCase).max(10),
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
  live?: Spec | null;
  updated?: string;
  spec: Spec;
};
export type Release = {
  matchesDraft?: boolean;
  version: number;
  spec: Spec;
  created: string;
  model: string | null;
};
export type Run = {
  id: string;
  agent: string;
  parent: string | null;
  comparison: string | null;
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

export type Resource = z.infer<typeof resourceSchema>;
export type Item = Resource & { revision: number };
// Direct commands route to review, never to a mutation of versions or live traffic.
export function requestsReview(message: string) {
  const command = message
    .trim()
    .replace(/[，,！!。\.\s]+/gu, "")
    .toLowerCase();
  return (
    /^(?:非常好|很好|好的?|可以了?|没问题|就这样|确认|ok)?(?:那就|现在|直接|请|帮我|给我|马上|正式){0,4}(?:把(?:这个|当前)(?:应用|智能体|agent))?(?:发布上线|发布|上线|发版|部署上线)(?:当前版本|这个版本|这个应用|这个agent|到线上|到生产环境|到生产)?(?:吧|了|一下)?$/u.test(
      command,
    ) ||
    /^(?:great|ok|yes|looksgood)?(?:please)?(?:publish|ship|release|deploy|golive)(?:it|this|thisagent|theagent|thisversion)?(?:now|please)?$/.test(
      command,
    )
  );
}
export type Turn = {
  action?: "review";
  goal: string;
  reply: string;
  suggestions: string[];
  model: string;
  at: string;
};
export type Bundle = { agent?: Spec; resources: Item[]; revision?: number };
export type Project = {
  id: string;
  title: string;
  agent: string | null;
  generation: number;
  updated: string;
  turns: Turn[];
  pending: Bundle | null;
};
export type StudioFrame =
  | { reply: string; composing: boolean }
  | { project: Project }
  | { error: string };
export type Workspace = {
  agents: Agent[];
  library: Item[];
  tools: string[];
  model: string | null;
  projects: (Omit<Project, "turns" | "pending"> & { proposing: boolean })[];
};
