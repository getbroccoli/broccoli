import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import type { ChildLauncher } from "@getbroccoli/api/testing";

/** Tracks only the detached groups this test started, even when two runners use the same launcher. */
export function processGroupChildLauncher(command: readonly string[]): ChildLauncher & {
  killAll(): Promise<void>;
  remaining(): Promise<number>;
} {
  const children = new Set<ChildProcess>();
  return {
    handOver: () => Promise.resolve(),
    start: (env, cwd) => {
      const child = spawn(command[0]!, command.slice(1), {
        env,
        cwd,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const exited = once(child, "exit").then(([code, signal]) => ({
        code: code as number | null,
        signal: signal as string | null,
      }));
      const pid = child.pid;
      if (pid === undefined || pid <= 1) {
        void exited.catch(() => {});
        throw new Error("Sandbox child did not start");
      }
      children.add(child);
      child.once("exit", () => children.delete(child));
      return { pid, exited, stdout: child.stdout, stderr: child.stderr };
    },
    killAll: () => {
      for (const child of children) {
        if (
          child.exitCode === null &&
          child.signalCode === null &&
          child.pid !== undefined &&
          child.pid > 1
        )
          killGroup(child.pid);
      }
      return Promise.resolve();
    },
    remaining: () => Promise.resolve(children.size),
  };
}

function killGroup(pid: number) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}
