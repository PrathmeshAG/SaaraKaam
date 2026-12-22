// Features that plug into the server. Each module lives in its own file and registers its own routes.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { z } from "zod";
import type { Actor, Core } from "../core.js";
import type { UserDoc } from "../domain/docs.js";
import type { Coll } from "../store/types.js";

export type Helpers = {
  /** The signed-in person, or a 401. Also refuses a paused account. */
  user(req: FastifyRequest): Promise<Actor>;
  /** Fastify preHandler: authenticate from the verified session and enforce the business-flow feature flag. */
  requireBusinessFlow(req: FastifyRequest): Promise<void>;
  /** The signed-in admin, or a 401. */
  admin(req: FastifyRequest, min?: "reviewer" | "admin" | "owner"): Actor;
  /** The person if signed in, otherwise null. For public pages that show a little more to the owner. */
  optionalUser(req: FastifyRequest): string | null;
  parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T>;
  idParam(req: FastifyRequest, name?: string): string;
};

export interface Module {
  name: string;
  register(app: FastifyInstance, core: Core, h: Helpers): void;
  /**
   * What this person's screens need, merged into GET /sync under `x[name]`. It runs only when the person's
   * version changed, and the result is cached per version, so a few small queries are fine.
   * Call `core.touch([userIds])` after any write that another person's screens must pick up.
   */
  snapshot?(userId: string, user: UserDoc): Promise<unknown>;
  /** Housekeeping that runs about once a minute (for example closing ended listings). Keep it to one small query. */
  sweep?(): Promise<void>;
  /** What the admin screens need, returned by GET /admin/data under `modules[name]`. */
  adminSnapshot?(): Promise<unknown>;
  /** The collections `adminSnapshot` reads. It is rebuilt only when one of them changes. */
  adminCollections?: readonly Coll[];
}

/** Add new modules to this list. */
import { jobsModule } from "./jobs.js";
import { socialModule } from "./social.js";
import { verificationModule } from "./verification.js";
import { walletModule } from "./wallet.js";
import { accountModule } from "./account.js";
import { contentModule } from "./content.js";
import { mediaModule } from "./media.js";
import { fraudModule } from "./fraud.js";
import { serviceCategoriesModule } from "./service-categories.js";
import { serviceCitiesModule } from "./service-cities.js";
import { supportModule } from "./support.js";
import { safetyModule } from "./safety.js";
export const modules: Module[] = [fraudModule, jobsModule, socialModule, verificationModule, walletModule, accountModule, contentModule, mediaModule, serviceCategoriesModule, serviceCitiesModule, supportModule, safetyModule];
