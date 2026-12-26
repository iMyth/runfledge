import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DB } from "./db.ts";
import { Problem } from "./runtime.ts";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const same = (left: string, right: string) =>
  timingSafeEqual(Buffer.from(hash(left)), Buffer.from(hash(right)));
const derive = (password: string, salt: string) =>
  new Promise<string>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key.toString("hex"))),
    ),
  );
const cookie = "runfledge_session";
export function auth(app: FastifyInstance, db: DB) {
  const token = process.env.RUNFLEDGE_TOKEN;
  if (token && token.length < 32)
    throw Error("RUNFLEDGE_TOKEN requires at least 32 characters.");
  async function valid(req: FastifyRequest) {
    if (token && same(req.headers.authorization || "", "Bearer " + token))
      return true;
    const id = req.cookies[cookie];
    return (
      !!id &&
      (
        await db`select 1 from sessions where token=${hash(id)} and expires>now()`
      ).length > 0
    );
  }
  app.addHook("onRequest", async (req, reply) => {
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Cache-Control", "no-store");
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? ""))
      throw new Problem("Local access only", 403);
    if (
      req.headers.origin &&
      req.headers.origin !== "http://" + req.headers.host &&
      req.headers.origin !== "https://" + req.headers.host
    )
      throw new Problem("Origin mismatch", 403);
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.headers["x-runfledge"] !== "1"
    )
      throw new Problem("Request header missing", 403);
    const route = req.routeOptions.url ?? "";
    if (
      route.startsWith("/api/") &&
      !["/api/health", "/api/session", "/api/login", "/api/setup"].includes(
        route,
      ) &&
      !(await valid(req))
    )
      throw new Problem("Sign in again.", 401);
  });
  app.get("/api/session", async (req) => {
    const [row] = await db`select password is null as setup from settings`;
    return { setup: row.setup, loggedIn: await valid(req) };
  });
  for (const action of ["login", "setup"]) {
    app.post(
      "/api/" + action,
      { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } },
      async (req, reply) => {
        const { password } = z
          .object({ password: z.string().min(12).max(256) })
          .parse(req.body);
        if (action === "setup") {
          const salt = randomBytes(24).toString("hex");
          const record = salt + ":" + (await derive(password, salt));
          const result =
            await db`update settings set password=${record} where password is null returning id`;
          if (!result.length) throw new Problem("Already initialized.", 409);
        } else {
          const [row] = await db`select password from settings`;
          const [salt, key] = (row?.password || "").split(":");
          if (!key || !same(key, await derive(password, salt)))
            throw new Problem("Incorrect password.", 401);
        }
        const id = randomBytes(32).toString("hex");
        await db`delete from sessions where expires<now()`;
        await db`insert into sessions values(${hash(id)},now()+interval '12 hours')`;
        reply.setCookie(cookie, id, {
          path: "/",
          httpOnly: true,
          sameSite: "strict",
          maxAge: 43200,
        });
        return { ok: true };
      },
    );
  }
  app.post("/api/logout", async (req, reply) => {
    await db`delete from sessions where token=${hash(req.cookies[cookie] || "")}`;
    reply.clearCookie(cookie, { path: "/" });
    return { ok: true };
  });
}
