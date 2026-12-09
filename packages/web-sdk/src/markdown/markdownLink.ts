import { editorViewCtx, type Editor } from "@milkdown/core";
import { linkSchema } from "@milkdown/preset-commonmark";

/** Where the link form acts: the link or selection it was opened on, with its title to keep. */
export type LinkTarget = {
  from: number;
  to: number;
  /** The link's address, or null when it was opened on text that is not a link. */
  href: string | null;
  title: string | null;
};

/**
 * The link form's target: the link at or in the selection, else the selection itself. Read when
 * the form opens, so a later click elsewhere cannot move the form's action.
 */
export function linkTargetOf(editor: Editor): LinkTarget {
  return editor.action((ctx) => {
    const { doc, selection } = ctx.get(editorViewCtx).state;
    const type = linkSchema.type(ctx);

    /** The link mark at `pos` and the range of text it covers, as `linkSchema` reads it. */
    const rangeOf = (pos: number) => {
      const $pos = doc.resolve(pos);
      const start = $pos.parent.childAfter($pos.parentOffset);
      const mark = start.node?.marks.find((each) => each.type === type);
      if (!start.node || !mark) return null;

      let startIndex = $pos.index();
      let from = $pos.start() + start.offset;
      let endIndex = startIndex + 1;
      let to = from + start.node.nodeSize;
      while (startIndex > 0 && mark.isInSet($pos.parent.child(startIndex - 1).marks)) {
        startIndex -= 1;
        from -= $pos.parent.child(startIndex).nodeSize;
      }
      while (endIndex < $pos.parent.childCount && mark.isInSet($pos.parent.child(endIndex).marks)) {
        to += $pos.parent.child(endIndex).nodeSize;
        endIndex += 1;
      }
      const attrs = mark.attrs as { href?: unknown; title?: unknown };
      return {
        from,
        to,
        href: typeof attrs.href === "string" ? attrs.href : "",
        title: typeof attrs.title === "string" ? attrs.title : null,
      };
    };

    let link: ReturnType<typeof rangeOf> = null;
    if (selection.empty) {
      link = rangeOf(selection.from);
    } else {
      for (const { $from, $to } of selection.ranges) {
        if (link) break;
        doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
          if (link) return false;
          if (node.isInline && type.isInSet(node.marks)) link = rangeOf(pos);
          return undefined;
        });
      }
    }

    return link ?? { from: selection.from, to: selection.to, href: null, title: null };
  });
}

/** Links the target's text with `href`, keeping the link's other attributes; inserts it when empty. */
export function setLinkAt(editor: Editor, target: LinkTarget, href: string) {
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const link = linkSchema.type(ctx);
    const mark = link.create({ href, title: target.title });
    const { state } = view;
    let transaction = state.tr.removeMark(target.from, target.to, link);

    if (target.from === target.to) {
      transaction = transaction.insertText(href, target.from, target.to);
      transaction = transaction.addMark(target.from, target.from + href.length, mark);
    } else {
      transaction = transaction.addMark(target.from, target.to, mark);
    }

    view.dispatch(transaction.scrollIntoView());
    view.focus();
  });
}

/** Removes the link mark from the target's text; nothing when the target is not a link. */
export function removeLinkAt(editor: Editor, target: LinkTarget) {
  if (target.href === null) return;
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const link = linkSchema.type(ctx);
    view.dispatch(view.state.tr.removeMark(target.from, target.to, link));
    view.focus();
  });
}
