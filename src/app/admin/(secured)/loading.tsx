import { PanelLoading } from "@/components/ui/PanelLoading";
import { adminPageStyle } from "@/features/admin/components/AdminPageHeader";

export default function AdminLoading() {
  return <PanelLoading label="Đang tải trang quản trị…" className={adminPageStyle} />;
}
