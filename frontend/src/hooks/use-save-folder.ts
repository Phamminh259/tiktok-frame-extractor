"use client";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { DirHandle, forgetDirectory, loadSavedDirectory, pickDirectory, SaveError, SaveItem, saveToDirectory, saveWithDialogOrDownload, supportsDirectoryPicker } from "@/lib/fs-save";

export function useSaveFolder() {
  const toast = useToast();
  const [dir, setDir] = useState<DirHandle | null>(null);
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSupported(supportsDirectoryPicker());
    loadSavedDirectory().then((h) => h && setDir(h));
  }, []);

  const pick = useCallback(async () => {
    try {
      const h = await pickDirectory();
      setDir(h);
      toast({ tone: "success", title: "Đã chọn thư mục lưu", desc: h.name });
    } catch (e) {
      const err = e as SaveError;
      if (err.code !== "CANCELLED") toast({ tone: "error", title: "Không chọn được thư mục", desc: err.message });
    }
  }, [toast]);

  const clear = useCallback(async () => {
    await forgetDirectory();
    setDir(null);
  }, []);

  const save = useCallback(
    async (items: SaveItem[]) => {
      if (!items.length) return;
      setBusy(true);
      try {
        if (dir) {
          const names = await saveToDirectory(dir, items);
          toast({ tone: "success", title: `Đã lưu ${names.length} ảnh vào "${dir.name}"`, desc: names.join(", ") });
        } else {
          const names: string[] = [];
          for (const it of items) names.push(await saveWithDialogOrDownload(it));
          toast({ tone: "success", title: `Đã lưu/tải ${names.length} ảnh`, desc: names.join(", ") });
        }
      } catch (e) {
        const err = e as SaveError;
        if (err.code === "CANCELLED") return;
        toast({ tone: "error", title: "Lưu ảnh thất bại", desc: err.message || "Lỗi ghi file." });
        if (err.code === "PERMISSION_DENIED" && err.message.includes("chọn lại")) setDir(null);
      } finally {
        setBusy(false);
      }
    },
    [dir, toast],
  );

  return { dir, dirName: dir?.name ?? null, supported, busy, pick, clear, save };
}

export type SaveFolder = ReturnType<typeof useSaveFolder>;
