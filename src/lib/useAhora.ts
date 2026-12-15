"use client";

import { useEffect, useState } from "react";

/** La hora actual (ms), actualizada cada `cadaMs`. Para barras de progreso y caducidades. */
export function useAhora(cadaMs: number) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(id);
  }, [cadaMs]);
  return ahora;
}
