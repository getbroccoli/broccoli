import { Checkbox } from "@getbroccoli/web-sdk/ui";

import type { AgentTokenAccess, AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AgentTokenAreaAccess } from "./AgentTokenAreaAccess";
import { AGENT_TOKEN_ACCESS_LABELS } from "./agentTokenText";

type Props = {
  areas: AgentTokensQuery["agentTokenOptions"]["areas"];
  /** The ticked areas by id, each with its access. */
  chosen: ReadonlyMap<string, AgentTokenAccess>;
  onChoose: (chosen: ReadonlyMap<string, AgentTokenAccess>) => void;
  offersPublish: boolean;
  publish: boolean;
  onPublish: (publish: boolean) => void;
};

/** The area whose tools publishing belongs to: the server refuses PUBLISH without it. */
const SANDBOXES_AREA = "sandboxes";

/** The areas a new token reaches, each with its own access, and whether it may publish. */
export function AgentTokenAreas({
  areas,
  chosen,
  onChoose,
  offersPublish,
  publish,
  onPublish,
}: Props) {
  const settable = areas.filter(({ id, accessChoices }) => {
    return chosen.has(id) && accessChoices.length > 1;
  });
  const setAll = (access: AgentTokenAccess) =>
    onChoose(new Map([...chosen, ...settable.map(({ id }) => [id, access] as const)]));

  const toggle = ({ id, accessChoices }: Props["areas"][number], ticked: boolean) => {
    const next = new Map(chosen);
    if (ticked) next.set(id, accessChoices.includes("READ_ONLY") ? "READ_ONLY" : "READ_AND_WRITE");
    else next.delete(id);
    onChoose(next);
    // Ticking the area again asks about publishing again.
    if (id === SANDBOXES_AREA && !ticked) onPublish(false);
  };

  return (
    <div role="group" aria-labelledby="agent-token-areas" className="flex flex-col gap-1">
      <div className="grid items-center gap-x-2 gap-y-1 text-sm sm:mb-1 sm:grid-cols-[1fr_auto]">
        <span id="agent-token-areas" className="font-medium">
          {t("mcpAgents.tokens.modules")}
        </span>
        <p className="text-muted-foreground sm:col-span-2">{t("mcpAgents.tokens.modulesHint")}</p>
        <div
          role="group"
          aria-label={t("mcpAgents.tokens.setAll")}
          className="flex items-center max-sm:gap-2 sm:col-start-2 sm:row-start-1 sm:mr-0.5"
        >
          <span aria-hidden className="text-muted-foreground">
            {t("mcpAgents.tokens.setAll")}
          </span>
          {(["READ_ONLY", "READ_AND_WRITE"] as const).map((access) => (
            <button
              key={access}
              type="button"
              disabled={settable.length === 0}
              onClick={() => setAll(access)}
              className={`rounded-lg font-medium underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 max-sm:h-11 max-sm:px-2.5 sm:h-7 ${access === "READ_ONLY" ? "sm:w-24" : "sm:w-32"}`}
            >
              {t(AGENT_TOKEN_ACCESS_LABELS[access])}
            </button>
          ))}
        </div>
      </div>
      {areas.map((area) => {
        const access = chosen.get(area.id);
        return (
          <div key={area.id}>
            <div className="flex items-center justify-between text-sm max-sm:flex-wrap">
              <label className="flex min-h-9 flex-1 items-center gap-3 max-sm:min-h-11">
                <Checkbox
                  aria-label={area.name}
                  checked={access !== undefined}
                  onCheckedChange={(ticked) => toggle(area, ticked)}
                />
                {area.name}
              </label>
              {access && (
                <AgentTokenAreaAccess
                  area={area}
                  access={access}
                  onChange={(next) => onChoose(new Map(chosen).set(area.id, next))}
                />
              )}
            </div>
            {area.id === SANDBOXES_AREA && access && offersPublish && (
              <label className="flex items-start gap-3 pt-0.5 pb-1 pl-7 text-sm">
                <Checkbox
                  aria-label={t("mcpAgents.tokens.canPublish")}
                  className="mt-0.5"
                  checked={publish}
                  onCheckedChange={onPublish}
                />
                <span className="flex flex-col gap-0.5">
                  {t("mcpAgents.tokens.canPublish")}
                  <span className="text-muted-foreground">
                    {t("mcpAgents.tokens.canPublishHint")}
                  </span>
                </span>
              </label>
            )}
          </div>
        );
      })}
    </div>
  );
}
