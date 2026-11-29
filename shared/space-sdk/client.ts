import { QueryClient } from "@tanstack/react-query";
import type { ActionDefinition, ActionsModule } from "./index";

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export type ApiRequest<
  TClientOrModule,
  K extends keyof TClientOrModule
> = TClientOrModule[K] extends (input: infer TInput) => Promise<any>
  ? TInput
  : TClientOrModule[K] extends ActionDefinition<infer TInput, any, any>
    ? TInput
    : never;

export type ApiResponse<
  TClientOrModule,
  K extends keyof TClientOrModule
> = TClientOrModule[K] extends (...args: any[]) => Promise<infer TOutput>
  ? TOutput
  : TClientOrModule[K] extends ActionDefinition<any, infer TOutput, any>
    ? TOutput
    : never;

export type ActionClient<TModule extends ActionsModule> = {
  [K in keyof TModule]: TModule[K] extends ActionDefinition<
    infer TInput,
    infer TOutput,
    any
  >
    ? [TInput] extends [void]
      ? () => Promise<TOutput>
      : (input: TInput) => Promise<TOutput>
    : never;
};

export function createActionClient<
  TModule extends ActionsModule
>(): ActionClient<TModule> {
  return new Proxy({} as ActionClient<TModule>, {
    get(_target, prop: string) {
      return async (input?: unknown) => {
        const response = await fetch(
          `/api/actions/${encodeURIComponent(prop)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ input: input ?? {} }),
          }
        );
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            (payload &&
              typeof payload.error === "string" &&
              payload.error) ||
            `Action ${prop} failed (${response.status})`;
          throw new Error(message);
        }
        return payload.data;
      };
    },
  });
}
