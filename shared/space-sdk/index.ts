import { z } from "zod";
export { z };

export interface Ctx {
  db: <TSchema = any>() => any;
  invalidateQueries: () => void;
  user?: { id: string; name?: string };
}

export interface ActionDefinition<TInput = any, TOutput = any, TCtx = Ctx> {
  description?: string;
  request?: z.ZodType<TInput>;
  response?: z.ZodType<TOutput>;
  schema?: z.ZodType<TInput>;
  handler: (inputOrCtx: any, ctxOrInput?: any) => Promise<TOutput>;
  _input?: TInput;
  _output?: TOutput;
}

export type ActionsModule = Record<string, ActionDefinition<any, any, any>>;

export function defineAction<
  TReqSchema extends z.ZodTypeAny,
  TResSchema extends z.ZodTypeAny,
  TCtx = Ctx
>(config: {
  description?: string;
  request: TReqSchema;
  response: TResSchema;
  handler: (
    ctx: TCtx,
    args: z.infer<TReqSchema>
  ) => Promise<z.infer<TResSchema>>;
}): ActionDefinition<z.infer<TReqSchema>, z.infer<TResSchema>, TCtx>;
export function defineAction<TOutput, TCtx = Ctx>(
  handler: (ctx: TCtx) => Promise<TOutput>
): ActionDefinition<void, TOutput, TCtx>;
export function defineAction<TSchema extends z.ZodTypeAny, TOutput, TCtx = Ctx>(
  schema: TSchema,
  handler: (input: z.infer<TSchema>, ctx: TCtx) => Promise<TOutput>
): ActionDefinition<z.infer<TSchema>, TOutput, TCtx>;
export function defineAction(
  arg1: any,
  arg2?: any
): ActionDefinition<any, any, any> {
  // Style 1: defineAction({ description, request, response, handler(ctx, args) })
  if (
    arg1 &&
    typeof arg1 === "object" &&
    typeof arg1.handler === "function" &&
    "request" in arg1
  ) {
    const config = arg1;
    return {
      description: config.description,
      request: config.request,
      response: config.response,
      schema: config.request,
      handler: async (firstArg: any, secondArg?: any) => {
        const isFirstCtx =
          firstArg &&
          typeof firstArg === "object" &&
          typeof firstArg.db === "function";
        const ctx = isFirstCtx ? firstArg : secondArg;
        const rawInput = isFirstCtx ? secondArg : firstArg;
        const parsed = config.request
          ? config.request.parse(rawInput ?? {})
          : rawInput;
        return config.handler(ctx, parsed);
      },
    };
  }

  // Style 2: defineAction((ctx) => ...)
  if (typeof arg1 === "function") {
    return {
      handler: async (firstArg: any, secondArg?: any) => {
        const ctx =
          firstArg &&
          typeof firstArg === "object" &&
          typeof firstArg.db === "function"
            ? firstArg
            : secondArg;
        return arg1(ctx);
      },
    };
  }

  // Style 3: defineAction(schema, (input, ctx) => ...)
  return {
    schema: arg1,
    request: arg1,
    handler: async (input: any, ctx: any) => {
      const parsed = arg1.parse(input ?? {});
      return arg2(parsed, ctx);
    },
  };
}
