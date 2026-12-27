import { type Edge, MarkerType } from "@xyflow/react";

import { t } from "@/i18n";

import {
  answerLabel,
  type Approval,
  APPROVAL_STEP,
  assigneeWords,
  clauseWords,
  dayWords,
  type DraftView,
  type Place,
  type Step,
  stepTitle,
  triggerWords,
} from "../../definition";
import { AGAIN_HANDLE, type CardData, type ProcessCardNode } from "./ProcessCard";
import { type ProcessLine, processLayoutOf, START_ID } from "./processLayout";

interface GraphInput {
  view: DraftView;
  place: Place;
  problemPlaces: readonly Place[];
  onSelect: (place: Place) => void;
  onAddAfter?: (stepKey: string | null) => void;
}

/** The cards and lines React Flow draws. */
export function processGraph({ onAddAfter, ...input }: GraphInput) {
  const { view } = input;
  const { steps, approval } = view.definition;
  const { positionOf, lines } = processLayoutOf(view.definition);
  const card = (id: string, place: Place, words: CardWords): ProcessCardNode => ({
    ...cardOf(place, words, input),
    id,
    position: positionOf.get(id)!,
  });
  const nodes = [
    card(
      START_ID,
      { kind: "start" },
      {
        title: t("processBuilder.start"),
        lines: startLines(view),
        onAddAfter: onAddAfter && (() => onAddAfter(null)),
      },
    ),
    ...steps.map((step) =>
      card(
        step.key,
        { kind: "step", key: step.key },
        {
          title: stepTitle(step.key, view),
          lines: stepLines(step, view),
          onAddAfter: onAddAfter && (() => onAddAfter(step.key)),
        },
      ),
    ),
  ];
  if (approval) {
    const words = {
      title: t("processBuilder.approval"),
      lines: [neededWords(approval)],
      onAddAfter: onAddAfter && (() => onAddAfter(APPROVAL_STEP)),
    };
    nodes.push(card(APPROVAL_STEP, { kind: "approval" }, words));
  }
  return { nodes, edges: lines.map((line) => edgeOf(line, view)) };
}

type CardWords = Pick<CardData, "title" | "lines" | "onAddAfter">;

function cardOf(
  place: Place,
  words: CardWords,
  input: Omit<GraphInput, "onAddAfter">,
): Omit<ProcessCardNode, "id" | "position"> {
  return {
    type: "processCard",
    // React Flow drops pointer events on a locked node, which would swallow the card's buttons.
    style: { pointerEvents: "all" },
    data: {
      ...words,
      isSelected: isSamePlace(place, input.place),
      hasProblem: input.problemPlaces.some((one) => isSamePlace(one, place)),
      onSelect: () => input.onSelect(place),
    },
  };
}

function isSamePlace(one: Place, other: Place): boolean {
  return one.kind === other.kind && (one.kind !== "step" || one.key === (other as typeof one).key);
}

function startLines(view: DraftView): string[] {
  const { trigger } = view.definition;
  const when = trigger?.kind === "on_event" ? (trigger.when ?? []) : [];
  return [triggerWords(view), ...conditionLines(when, view)];
}

function stepLines(step: Step, view: DraftView): string[] {
  if (step.kind === "action") return [t("processBuilder.step.action.detail")];
  const { assignee, due } = step.task;
  return [
    assigneeWords(assignee, view),
    t("processBuilder.step.dueLine", { day: dayWords(due, view) }),
    ...conditionLines(step.onlyWhen ?? [], view),
  ];
}

function conditionLines(clauses: NonNullable<Step["onlyWhen"]>, view: DraftView): string[] {
  if (clauses.length === 0) return [];
  const condition = clauses.map((clause) => clauseWords(clause, view)).join("; ");
  return [t("processBuilder.step.conditional", { condition })];
}

function neededWords({ steps, needed }: Approval): string {
  if (needed === "all") return t("processBuilder.approval.cardAll");
  return t("processBuilder.approval.cardSome", {
    needed: String(needed),
    all: String(steps.length),
  });
}

function edgeOf({ from, to, result, again }: ProcessLine, view: DraftView): Edge {
  const answer = result === null ? "" : answerLabel(from, result, view);
  const label = [answer, again && t("processBuilder.canvas.again")].filter(Boolean).join(" · ");
  const handle = again ? { sourceHandle: AGAIN_HANDLE, targetHandle: AGAIN_HANDLE } : {};
  return {
    id: `${from}:${to}:${result ?? ""}:${again ? "again" : ""}`,
    source: from,
    target: to,
    ...handle,
    type: "smoothstep",
    label: label || undefined,
    labelStyle: { fill: "var(--color-foreground)", fontSize: 11 },
    labelBgStyle: { fill: "var(--color-background)" },
    labelBgPadding: [4, 2],
    labelBgBorderRadius: 4,
    markerEnd: { type: MarkerType.ArrowClosed, color: LINE_COLOUR },
    style: { stroke: LINE_COLOUR, strokeDasharray: again ? "5 4" : undefined },
  };
}

const LINE_COLOUR = "var(--color-muted-foreground)";
