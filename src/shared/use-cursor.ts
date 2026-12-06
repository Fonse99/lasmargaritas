"use client";

import { useState } from "react";
import { pageParams } from "@/shared/paging";
import type { PageSize } from "@/shared/paging";

export function useCursor() {
  const [size, setSize] = useState<PageSize>(10);
  const [trail, setTrail] = useState<readonly string[]>([]);
  const [revision, setRevision] = useState(0);

  function reset() {
    setTrail([]);
  }

  function restart() {
    reset();
    setRevision((value) => value + 1);
  }

  function resize(value: PageSize) {
    setSize(value);
    reset();
  }

  return {
    size,
    revision,
    params: pageParams(size, trail.at(-1) ?? null),
    hasPrevious: trail.length > 0,
    previous: () => setTrail((items) => items.slice(0, -1)),
    next: (cursor: string) => setTrail((items) => [...items, cursor]),
    reset,
    restart,
    resize,
  };
}
