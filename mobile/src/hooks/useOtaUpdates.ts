import { useEffect } from "react";
import { File, Paths } from "expo-file-system";
import * as Updates from "expo-updates";

/** מזהים שכבר גרמו ל-`reloadAsync` בתהליך הנוכחי (הקומפוננטה יכולה לעלות מחדש). */
const reloadedIds = new Set<string>();

function manifestId(manifest: { id?: unknown } | null | undefined): string | null {
  return typeof manifest?.id === "string" && manifest.id.length > 0 ? manifest.id : null;
}

function reloadMarker(): File | null {
  try {
    return new File(Paths.cache, "ota-reloaded-update-id.txt");
  } catch {
    return null;
  }
}

/** נשמר בדיסק כי `reloadAsync` הורג את התהליך ומאפס את ה-`Set`. */
function readPersistedReloadId(): string | null {
  try {
    const marker = reloadMarker();
    if (marker == null || !marker.exists) return null;
    const id = marker.textSync().trim();
    return id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

function rememberReload(updateId: string): void {
  reloadedIds.add(updateId);
  try {
    reloadMarker()?.write(updateId);
  } catch {
    // בלי הקובץ עדיין יש הגנה בתוך התהליך הנוכחי.
  }
}

function alreadyReloaded(updateId: string): boolean {
  return reloadedIds.has(updateId) || readPersistedReloadId() === updateId;
}

export function useOtaUpdates(): void {
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;

    let cancelled = false;

    async function checkForUpdate(): Promise<void> {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (cancelled || !update.isAvailable) return;

        const availableId = manifestId(update.manifest);
        if (availableId == null || availableId === Updates.updateId || alreadyReloaded(availableId)) return;

        const fetched = await Updates.fetchUpdateAsync();
        if (cancelled || !fetched.isNew) return;

        const fetchedId = manifestId(fetched.manifest);
        if (fetchedId == null || fetchedId === Updates.updateId || alreadyReloaded(fetchedId)) return;

        rememberReload(fetchedId);
        await Updates.reloadAsync();
      } catch {
        // Update checks must never block the app from opening.
      }
    }

    void checkForUpdate();

    return () => {
      cancelled = true;
    };
  }, []);
}
