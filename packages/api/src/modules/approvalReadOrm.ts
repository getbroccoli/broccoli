import { AsyncLocalStorage } from "node:async_hooks";

import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

/** Record and permission adapters keep their ORM when a locked approval needs both to read in its transaction. */
export function createApprovalReadOrm(pool: Orm): {
  orm: Orm;
  readIn: <T>(tx: Tx, work: () => Promise<T>) => Promise<T>;
} {
  const approvalRead = new AsyncLocalStorage<Tx>();
  const currentOrm = () => ormOf(approvalRead.getStore() ?? pool);
  const orm = new Proxy(pool, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key);
      if (typeof value !== "function" || key === "constructor") return value;
      // An adapter may capture a method at startup, before a transaction exists.
      return (...args: unknown[]) => {
        const receiver = currentOrm();
        const method = Reflect.get(receiver, key) as (...args: unknown[]) => unknown;
        return Reflect.apply(method, receiver, args);
      };
    },
  });
  return { orm, readIn: (tx, work) => approvalRead.run(tx, work) };
}
