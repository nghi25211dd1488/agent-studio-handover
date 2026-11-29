export function actionFields<_TModule>(): Record<
  string,
  Record<string, Record<string, never>>
> {
  return new Proxy(
    {},
    {
      get() {
        return new Proxy(
          {},
          {
            get() {
              return {};
            },
          }
        );
      },
    }
  );
}
