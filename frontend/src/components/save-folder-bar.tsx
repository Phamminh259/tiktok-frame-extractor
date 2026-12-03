"use client";
import { FolderOpen, FolderX, HardDrive } from "lucide-react";
import type { SaveFolder } from "@/hooks/use-save-folder";
import { Button } from "@/components/ui/button";

export function SaveFolderBar({ folder }: { folder: SaveFolder }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-background/40 p-2.5">
      <HardDrive className="ml-1 size-4 text-sky-400" />
      <div className="min-w-0 flex-1 text-sm">
        {folder.dirName ? (
          <>
            <span className="text-muted-foreground">Thư mục lưu: </span>
            <span className="font-medium text-sky-300">📁 {folder.dirName}</span>
            <p className="text-[11px] text-muted-foreground">Trình duyệt chỉ hiển thị tên thư mục (không lộ đường dẫn đầy đủ vì lý do bảo mật).</p>
          </>
        ) : folder.supported ? (
          <span className="text-muted-foreground">Chưa chọn thư mục – ảnh sẽ lưu qua hộp thoại “Lưu thành”.</span>
        ) : (
          <span className="text-amber-300">Trình duyệt không hỗ trợ chọn thư mục. Dùng Chrome/Edge để lưu thẳng vào thư mục; hiện sẽ tải file thông thường.</span>
        )}
      </div>
      {folder.supported && (
        <Button variant="accent" size="sm" onClick={folder.pick}><FolderOpen /> {folder.dirName ? "Đổi thư mục" : "Chọn thư mục lưu"}</Button>
      )}
      {folder.dirName && <Button variant="ghost" size="sm" onClick={folder.clear} aria-label="Bỏ chọn thư mục"><FolderX /></Button>}
    </div>
  );
}
