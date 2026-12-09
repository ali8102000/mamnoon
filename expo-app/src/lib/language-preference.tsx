import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";

export type AppLanguage = "ar" | "ku" | "en";
type LanguageContextValue = { language: AppLanguage; setLanguage: (language: AppLanguage) => Promise<void>; ready: boolean };

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = "mamnoon.customer.language";

export function LanguagePreferenceProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("ar");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (active && (saved === "ar" || saved === "ku" || saved === "en")) setLanguageState(saved);
      })
      .catch((error) => console.warn("[language] Could not load saved preference:", error))
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const setLanguage = async (next: AppLanguage) => {
    await SecureStore.setItemAsync(STORAGE_KEY, next);
    setLanguageState(next);
  };

  const value = useMemo(() => ({ language, setLanguage, ready }), [language, ready]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguagePreference() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguagePreference must be used within LanguagePreferenceProvider");
  return context;
}
