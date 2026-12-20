"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

export function GuardedLink({ href, canLeave, className, children }: {
  href: string;
  canLeave?: () => boolean | Promise<boolean>;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Link href={href} className={className} onClick={async (event) => {
      if (!canLeave || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (await canLeave()) router.push(href);
    }}>
      {children}
    </Link>
  );
}
