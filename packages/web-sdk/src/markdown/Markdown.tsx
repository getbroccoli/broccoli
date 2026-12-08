import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { t } from "../copy";
import { imageOf, type MarkdownAttachment } from "./markdownImage";
import { markdownUrl } from "./markdownUrl";
import { tooComplexToFormat } from "./tooComplexToFormat";

type Props = {
  text: string;
  attachments?: readonly MarkdownAttachment[];
};

/**
 * One record's Markdown as formatted text: no raw HTML, safe links in a new tab, and images only
 * from the record's own attachments.
 */
export function Markdown({ text, attachments }: Props) {
  // Too complex to format: show it as it is, escaped, instead of letting the parsers block.
  if (tooComplexToFormat(text)) {
    return <div className={`${MARKDOWN_STYLES} whitespace-pre-wrap break-words`}>{text}</div>;
  }

  return (
    <div className={MARKDOWN_STYLES}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrl}
        components={componentsFor(attachments)}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/** The app's styles for Markdown, shared with the editor so it looks like the rendered text. */
export const MARKDOWN_STYLES = [
  "text-sm leading-relaxed text-foreground/80",
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground",
  "[&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground",
  "[&_h4]:mt-3 [&_h4]:mb-1 [&_h4]:text-sm [&_h4]:font-semibold [&_h4]:text-foreground",
  "[&_h5]:mt-3 [&_h5]:mb-1 [&_h5]:text-sm [&_h5]:font-semibold [&_h5]:text-foreground",
  "[&_h6]:mt-3 [&_h6]:mb-1 [&_h6]:text-sm [&_h6]:font-semibold [&_h6]:text-foreground",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
  "[&_li]:my-0.5 [&_li>p]:my-0",
  "[&_a]:text-brand-deep [&_a]:underline [&_a]:underline-offset-2",
  "[&_strong]:font-semibold [&_strong]:text-foreground",
  "[&_em]:italic",
  "[&_del]:line-through",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]",
  "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:whitespace-pre [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_table]:text-sm",
  "[&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-2 [&_th]:py-1 [&_th]:font-medium",
  "[&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_img]:max-w-full [&_img]:rounded-lg",
  "[&_input]:mr-1.5 [&_input]:align-middle",
  "[&_.tableWrapper]:overflow-x-auto",
].join(" ");

/** Keeps only an address `markdownUrl` allows for its attribute, dropping anything else. */
function safeUrl(url: string, key: string): string {
  return key === "href" || key === "src" ? markdownUrl(url, key) : "";
}

/** Draws each element with the safety rules, shifting headings below the page's own `h1`. */
function componentsFor(attachments: readonly MarkdownAttachment[] | undefined): Components {
  return {
    h1: ({ children }) => <h2>{children}</h2>,
    h2: ({ children }) => <h3>{children}</h3>,
    h3: ({ children }) => <h4>{children}</h4>,
    h4: ({ children }) => <h5>{children}</h5>,
    h5: ({ children }) => <h6>{children}</h6>,
    h6: ({ children }) => <h6>{children}</h6>,
    a: ({ href, children }) =>
      href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ) : (
        <span>{children}</span>
      ),
    img: ({ src, alt }) => {
      const image = imageOf(src ?? "", attachments);
      const label = alt || t("markdown.image");

      if (image.kind === "IMAGE") {
        return <img src={image.url} alt={alt ?? ""} loading="lazy" />;
      }
      if (image.kind === "LINK") {
        return (
          <a href={image.url} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        );
      }
      return <span>{label}</span>;
    },
    input: ({ type, checked }) => <input type={type} checked={checked} disabled readOnly />,
    table: ({ children }) => (
      <div className="overflow-x-auto">
        <table>{children}</table>
      </div>
    ),
  };
}
