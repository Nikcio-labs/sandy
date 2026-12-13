import { useEffect, useMemo, useState } from "react";
import { ACTION_TIMEOUT_MS, withActionTimeout } from "../../../common/lib/actionTimeout";
import { checkKitPatterns } from "../../../domain/templates";
import { validateKitInputs, type KitArguments, type KitOption, type PatternResults } from "../kit";

export function useKitValidation(kits: KitOption[], values: KitArguments) {
  const [results, setResults] = useState<PatternResults>(() => new Map());
  const { byKit, pending, checked, inputValid } = useMemo(
    () => validateKitInputs(kits, values, results),
    [kits, values, results],
  );
  const [failed, setFailed] = useState<typeof pending | null>(null);

  useEffect(() => {
    if (!pending.length || failed === pending) return;
    let active = true;
    void withActionTimeout(ACTION_TIMEOUT_MS, "Tool validation timed out.", () =>
      checkKitPatterns(pending),
    ).then(
      (matches) => {
        if (!active) return;
        const next = new Map(checked);
        pending.forEach(({ argument, value }, index) => {
          next.set(argument, { value, matches: matches[index] });
        });
        setResults(next);
      },
      () => {
        if (active) setFailed(pending);
      },
    );
    return () => {
      active = false;
    };
  }, [pending, checked, failed]);

  return {
    byKit,
    inputValid,
    checking: pending.length > 0 && failed !== pending,
    failed: failed === pending,
    retry: () => setFailed(null),
  };
}

export type KitValidation = ReturnType<typeof useKitValidation>;
