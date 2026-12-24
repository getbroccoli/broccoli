import type { ComponentRenderProps } from "@json-render/react";
import { use, useState } from "react";

import { PageHeader } from "@/shell";

import { PageNotice } from "./pageNotice";
import { PageSide } from "./pageSide";
import { PageTitle } from "./pageTitle";
import { PageTrail } from "./pageTrail";

type Props = { title: string; subtitle?: string; titleField?: string };

/**
 * A page's frame: its title and subtitle as the page heading with the `actions` slot beside them,
 * the page's notice, then its children. With a `side` slot, the children form the main column and the slot a side
 * column from wide screens up; on narrow ones the side column comes first, in reading order too. With a
 * title field, the form that lists it draws the title in place of `title`.
 */
export function PagePart({ element, children, slots }: ComponentRenderProps<Props>) {
  const { title, subtitle, titleField } = element.props;
  // A side slot with no parts leaves the page one column: an empty side column only narrows the children.
  const parts = slots?.side;
  const side = Array.isArray(parts) && parts.length === 0 ? undefined : parts;
  const notice = use(PageNotice);
  const trail = use(PageTrail);
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <PageTitle value={titleField ? { field: titleField, host } : null}>
      <div className="flex flex-col">
        <PageHeader
          title={title}
          description={subtitle}
          actions={slots?.actions}
          trail={trail}
          titleHost={titleField ? setHost : undefined}
        />
        {notice}
        {side ? (
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <aside className="flex min-w-0 flex-col gap-6 empty:hidden lg:col-start-2 lg:row-start-1 lg:w-80">
              <PageSide value>{side}</PageSide>
            </aside>
            <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
              {children}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">{children}</div>
        )}
      </div>
    </PageTitle>
  );
}
