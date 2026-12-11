/** Company news management: owners, admins and members with Inicio at edit. */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { postIdInput, postInput, publishInput } from "@/lib/directory/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/news/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withNews<T>(session: Session, run: (s: Service, ctx: PeopleContext) => Promise<T>) {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/news/service"),
  ]);
  return run(service, await requireModule(session, ["home"], "edit"));
}

export const listCompanyPostsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withNews(context.session, (s, ctx) => s.listPosts(ctx)));

export const saveCompanyPostFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(postInput))
  .handler(({ data, context }) =>
    withNews(context.session, (s, ctx) =>
      s.savePost(ctx, data.id, {
        title: data.title,
        body: data.body,
        ...(data.pinned === undefined ? {} : { pinned: data.pinned }),
      }),
    ),
  );

export const setCompanyPostPublishedFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(publishInput))
  .handler(({ data, context }) =>
    withNews(context.session, (s, ctx) => s.setPublished(ctx, data.id, data.published)),
  );

export const deleteCompanyPostFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(postIdInput))
  .handler(({ data, context }) =>
    withNews(context.session, (s, ctx) => s.deletePost(ctx, data.id)),
  );
