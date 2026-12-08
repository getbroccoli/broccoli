import { SANDBOX_CHILD_UID } from "./childLauncher";

/** Every cleanup root must be its own mount, with no mounted descendants. */
export function assertCleanupMounts(
  mountInfo: string,
  devices: Readonly<Record<string, bigint>>,
  roots: Readonly<Record<string, string>>,
  activeMountIds: Readonly<Record<string, string>>,
): void {
  const mounts = mountInfo.trim().split("\n").map(readMount);
  for (const [root, type] of Object.entries(roots)) {
    const [here, duplicate] = mounts.filter((mount) => mount.path === root);
    if (
      !here ||
      duplicate ||
      here.type !== type ||
      here.root !== "/" ||
      here.id !== activeMountIds[root] ||
      devices["/"] === undefined ||
      devices[root] === undefined ||
      devices[root] === devices["/"] ||
      mounts.some(
        (mount) =>
          mount.path.startsWith(root + "/") ||
          (mount.path !== root && mount.device === here.device),
      )
    ) {
      throw new Error("Sandbox cleanup root isn't a distinct mount");
    }
  }
}

/** The explicit ids whose owner or creator is the sandbox uid. */
export function sandboxIpcIds(contents: string): string[] {
  const [header, ...rows] = contents.trim().split("\n").map(fieldsOf);
  const owner = header!.indexOf("uid");
  const creator = header!.indexOf("cuid");
  if (owner < 0 || creator < 0 || !["shmid", "semid", "msqid"].includes(header![1] ?? "")) {
    throw new Error("Cannot identify sandbox IPC objects");
  }
  return rows.flatMap((row) => {
    const id = row[1];
    if (!isDecimal(id) || !isDecimal(row[owner]) || !isDecimal(row[creator])) {
      throw new Error("Cannot identify sandbox IPC objects");
    }
    return [row[owner], row[creator]].includes(String(SANDBOX_CHILD_UID)) ? [id] : [];
  });
}

function readMount(line: string): {
  path: string;
  root: string;
  type: string;
  device: string;
  id: string;
} {
  const [mount, filesystem] = line.split(" - ");
  const [id, , device, root, path] = mount?.split(" ") ?? [];
  const type = filesystem?.split(" ")[0];
  if (!id || !device || !root || !path || !type)
    throw new Error("Cannot identify sandbox cleanup mounts");
  return {
    path: path.replace(/\\([0-7]{3})/g, (_match, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8)),
    ),
    type,
    device,
    root,
    id,
  };
}

function fieldsOf(line: string): string[] {
  return line.trim().split(/\s+/);
}

function isDecimal(value: string | undefined): value is string {
  return value !== undefined && /^\d+$/.test(value);
}
