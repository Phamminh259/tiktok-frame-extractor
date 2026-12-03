import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: "TikTok Frame Extractor & Gemini Image Editor",
  description: "Trích xuất frame từ video TikTok, phân tích và chỉnh sửa bằng Gemini, lưu vào thư mục tùy chỉnh.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="dark">
      <body className="min-h-screen font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
