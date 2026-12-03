import { useState, useCallback } from "react";
import { apiFetch } from "../lib/api";

export function useDemoMode(mockData) {
  const [mode, setMode] = useState("demo");
  const [data, setData] = useState(mockData);
  const [isFallback, setIsFallback] = useState(false);

  const fetchData = useCallback(
    async (endpoint) => {
      if (mode === "demo") {
        setData(mockData);
        setIsFallback(false);
        return mockData;
      }

      try {
        const liveData = await apiFetch(endpoint);
        setData(liveData);
        setIsFallback(false);
        return liveData;
      } catch {
        setData(mockData);
        setIsFallback(true);
        return mockData;
      }
    },
    [mode, mockData]
  );

  return { mode, setMode, data, isFallback, fetchData };
}
