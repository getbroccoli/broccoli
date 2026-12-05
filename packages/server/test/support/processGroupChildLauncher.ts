import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import type { ChildLauncher } from "@broccoli/api/testing";

/** Tracks only the detached groups this test started, even when two runners use the same launcher. */
export function processGroupChildLauncher(command: readonly string[]): ChildLauncher & {
  killAll(): Promise<void>;
  remaining(): Promise<number>;
} {
  const groups = new Set<number>();
  return {
    handOver: () => Promise.resolve(),
    start: (env, cwd) => {
      const child = spawn(command[0]!, command.slice(1), {
        env,
        cwd,
        detached: true,
        stdio: "ignore",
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
      groups.add(pid);
      return {
        pid,
        exited,
        stop: () => {
          if (child.exitCode === null && child.signalCode === null) killGroup(pid);
        },
      };
    },
    killAll: () => {
      for (const pid of groups) killGroup(pid);
      return Promise.resolve();
    },
    remaining: async () => {
      if (!groups.size) return 0;
      const { stdout } = await promisify(execFile)("ps", ["-eo", "pgid=,stat="]);
      const live = stdout
        .trim()
        .split("\n")
        .map((line) => line.trim().split(/\s+/))
        .filter(([group, state]) => groups.has(Number(group)) && !state?.startsWith("Z"));
      const occupied = new Set(live.map(([group]) => Number(group)));
      for (const pid of groups) if (!occupied.has(pid)) groups.delete(pid);
      return live.length;
    },
  };
}

function killGroup(pid: number) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}
