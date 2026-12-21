"use client";

import { useState } from "react";

type Props = { src: string; alt: string; className?: string; loading?: "lazy" | "eager"; decoding?: "async" };

export function WorkImage(props: Props) {
  return <ImageAttempt key={props.src} {...props} />;
}

function ImageAttempt({ src, alt, ...props }: Props) {
  const [attempt, setAttempt] = useState(0);
  const file = /^https:\/\/u\.pone\.rs\/([a-z0-9_-]{1,128}\.(?:png|jpe?g|webp|gif|avif))$/i.exec(src)?.[1];
  if (attempt > (file ? 1 : 0)) {
    return (
      <button type="button" onClick={() => setAttempt(0)}
        className="block min-h-11 w-full rounded-xl bg-blue-50 p-3 text-sm font-medium text-[#0066cc] dark:bg-blue-950 dark:text-blue-200">
        Không tải được ảnh · Thử lại
      </button>
    );
  }
  return <img {...props} key={attempt} alt={alt} referrerPolicy="no-referrer"
    src={file && !attempt ? "/api/question-image?file=" + file : src}
    onError={() => setAttempt(attempt + 1)} />;
}
