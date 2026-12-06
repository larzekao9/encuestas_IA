"use client";

import { useEffect, useRef } from "react";

// Cuando llega un mensaje nuevo, baja hasta él (no mueve la página al abrirla)
export function ScrollToNew({ count }: { count: number }) {
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(count);
  useEffect(() => {
    if (count > seen.current) end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    seen.current = count;
  }, [count]);
  return <div ref={end} />;
}
