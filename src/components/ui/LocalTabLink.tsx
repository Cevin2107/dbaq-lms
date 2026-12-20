"use client";

import type { ComponentPropsWithoutRef } from "react";

export function LocalTabLink({
  href, canLeave, ...props
}: Omit<ComponentPropsWithoutRef<"a">, "href" | "onClick"> & {
  href: string;
  canLeave?: () => boolean | Promise<boolean>;
}) {
  return (
    <a {...props} href={href} onClick={async (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
          (props.target && props.target !== "_self") || props.download != null) return;
      event.preventDefault();
      if (props["aria-current"] === "page" || new URL(href, window.location.href).href === window.location.href ||
          (canLeave && !(await canLeave()))) return;
      // Next observes native history changes without fetching the current route again.
      window.history.pushState(null, "", href);
    }} />
  );
}
