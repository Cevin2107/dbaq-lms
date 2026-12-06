"use client";

import DatabaseSizeCard from "@/components/DatabaseSizeCard";
import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { startRegistration } from "@simplewebauthn/browser";
import { Fingerprint, Lock, Save, ShieldCheck, Trash2, Settings, KeyRound } from "lucide-react";
import Toast from "@/components/Toast";

type PasskeyDevice = {
  id: string;
  name: string | null;
  created_at: string;
};

export default function SettingsPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [passkeyName, setPasskeyName] = useState("");
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [revokingPasskeyId, setRevokingPasskeyId] = useState<string | null>(null);
  const [passkeyListLoading, setPasskeyListLoading] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyDevice[]>([]);

  useEffect(() => {
    void loadPasskeys();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setToast({ message: "Mật khẩu xác nhận không khớp", type: "error" });
      return;
    }
    
    if (newPassword.length < 6) {
      setToast({ message: "Mật khẩu mới phải có ít nhất 6 ký tự", type: "error" });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Không thể đổi mật khẩu");
      }
      
      setToast({ message: "Đổi mật khẩu thành công!", type: "success" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      setToast({ message: err.message || "Có lỗi xảy ra", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const loadPasskeys = async () => {
    setPasskeyListLoading(true);
    try {
      const res = await fetch("/api/admin/passkeys");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể tải danh sách passkey");
      }
      setPasskeys(data.passkeys || []);
    } catch (err: any) {
      setToast({ message: err.message || "Không thể tải danh sách passkey", type: "error" });
    } finally {
      setPasskeyListLoading(false);
    }
  };

  const handleRegisterPasskey = async () => {
    setPasskeyLoading(true);
    try {
      const optionsRes = await fetch("/api/admin/passkeys/register-options", { method: "POST" });
      const options = await optionsRes.json();
      if (!optionsRes.ok) {
        throw new Error(options.error || "Không thể tạo yêu cầu đăng ký");
      }

      const attestationResponse = await startRegistration({ optionsJSON: options });
      const verifyRes = await fetch("/api/admin/passkeys/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attestationResponse,
          name: passkeyName,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        throw new Error(verifyData.error || "Xác minh passkey thất bại");
      }

      setToast({ message: "Đăng ký passkey thành công!", type: "success" });
      setPasskeyName("");
      await loadPasskeys();
    } catch (err: any) {
      setToast({ message: err.message || "Không thể đăng ký passkey", type: "error" });
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleRevokePasskey = async (id: string) => {
    if (passkeyLoading || revokingPasskeyId) return;
    if (!confirm("Bạn có chắc chắn muốn thu hồi thiết bị này không?")) return;
    setRevokingPasskeyId(id);
    try {
      const res = await fetch(`/api/admin/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        if (res.status === 401) {
          setToast({ message: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để thu hồi passkey.", type: "error" });
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }

      setPasskeys((current) => current.filter((item) => item.id !== id));
      setToast({ message: "Thu hồi thiết bị thành công!", type: "success" });
    } catch (error) {
      console.error("Error revoking admin passkey:", error);
      setToast({ message: "Không thể thu hồi passkey. Hãy thử lại.", type: "error" });
    } finally {
      setRevokingPasskeyId(null);
    }
  };

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title="Cài đặt" description="Quản lý mật khẩu và thiết bị đăng nhập của tài khoản quản trị." />

      <nav aria-label="Mục cài đặt" className="flex flex-wrap gap-2">
        {[["password", "Mật khẩu"], ["passkeys", "Passkey"], ["storage", "Dung lượng"]].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-10 items-center rounded-full border border-slate-200 px-4 text-sm font-semibold hover:bg-blue-50 dark:border-white/10 dark:hover:bg-white/5">{label}</a>
        ))}
      </nav>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
          {/* Change Password Card */}
          <div id="password" className="scroll-mt-4 rounded-[2rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-6 sm:p-8">
            <div className="flex items-center gap-3.5 mb-6 pb-4 border-b border-slate-100 dark:border-white/5">
              <div className="p-3 rounded-2xl bg-blue-500/10 dark:bg-blue-500/20 text-[#0066cc] dark:text-blue-400">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-[-0.01em]">Đổi mật khẩu</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Dùng mật khẩu hiện tại để xác nhận thay đổi.</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="admin-currentPassword" className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-2">Mật khẩu hiện tại</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input 
                    type="password" 
                    required
                    id="admin-currentPassword" autoComplete="current-password" value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 rounded-2xl text-xs font-semibold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none"
                    placeholder="Nhập mật khẩu đang dùng"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label htmlFor="admin-newPassword" className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-2">Mật khẩu mới</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input 
                      type="password" 
                      required
                      id="admin-newPassword" autoComplete="new-password" value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      className="w-full pl-11 pr-4 py-3 bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 rounded-2xl text-xs font-semibold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none"
                      placeholder="Ít nhất 6 ký tự"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="admin-confirmPassword" className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-2">Xác nhận mật khẩu</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input 
                      type="password" 
                      required
                      id="admin-confirmPassword" autoComplete="new-password" value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      className="w-full pl-11 pr-4 py-3 bg-slate-50/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 rounded-2xl text-xs font-semibold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none"
                      placeholder="Nhập lại mật khẩu mới"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button 
                  type="submit" 
                  disabled={loading || !currentPassword || !newPassword || !confirmPassword} 
                  className="rounded-full bg-gradient-to-r from-[#0066cc] to-sky-600 hover:from-blue-700 hover:to-sky-700 text-white shadow-lg shadow-blue-500/25 px-7 py-2.5 text-xs font-bold transition-all active:scale-[0.98]"
                >
                  <Save className="h-4 w-4 mr-2" /> {loading ? "Đang lưu thay đổi..." : "Cập nhật mật khẩu"}
                </Button>
              </div>
            </form>
          </div>

          {/* Passkey Fingerprint Card */}
          <div id="passkeys" className="scroll-mt-4 rounded-[2rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/5">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-[-0.01em]">Thiết bị Passkey</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Đăng ký thiết bị để đăng nhập nhanh tức thì bằng TouchID / Windows Hello / FaceID.
                </p>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <Fingerprint className="h-6 w-6" />
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-2">Tên thiết bị (tùy chọn)</label>
                <input
                  type="text"
                  value={passkeyName}
                  onChange={(e) => setPasskeyName(e.target.value)}
                  placeholder="Ví dụ: MacBook Pro M2, Laptop Dell cá nhân..."
                  className="w-full rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] px-4 py-3 text-xs font-semibold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-[#0066cc] transition-all outline-none"
                />
              </div>

              <div className="flex justify-end">
                <Button 
                  type="button" 
                  onClick={handleRegisterPasskey} 
                  disabled={passkeyLoading || revokingPasskeyId !== null}
                  className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-7 py-2.5 shadow-lg shadow-emerald-600/25 transition-all active:scale-[0.98]"
                >
                  <Fingerprint className="h-4 w-4 mr-2" /> {passkeyLoading ? "Đang xử lý..." : "Đăng ký Passkey mới"}
                </Button>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-100 dark:border-white/5 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Danh sách Thiết bị đã liên kết</h4>
                <span className="text-[11px] font-semibold text-slate-400">{passkeys.length} thiết bị</span>
              </div>
              {passkeyListLoading ? (
                <div className="flex items-center justify-center p-6 text-xs text-slate-400">
                  <div className="animate-spin w-4 h-4 border-2 border-[#0066cc] border-t-transparent rounded-full mr-2" />
                  Đang tải danh sách thiết bị...
                </div>
              ) : passkeys.length === 0 ? (
                <div className="text-center py-6 border border-dashed border-slate-200 dark:border-white/10 rounded-2xl">
                  <p className="text-xs text-slate-400 italic">Chưa có thiết bị nào được đăng ký passkey.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {passkeys.map((item) => (
                    <div 
                      key={item.id} 
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] p-3 transition-all hover:border-slate-300 dark:hover:border-white/20 sm:p-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                          <Fingerprint className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="break-words text-xs font-bold text-slate-900 dark:text-white">{item.name || "Thiết bị không tên"}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ngày tạo: {new Date(item.created_at).toLocaleString("vi-VN")}</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRevokePasskey(item.id)}
                        disabled={passkeyLoading || revokingPasskeyId !== null}
                        loading={revokingPasskeyId === item.id}
                        aria-label={`Thu hồi passkey của ${item.name || "thiết bị không tên"}`}
                        className="min-h-11 shrink-0 gap-1.5 rounded-full px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40 sm:px-3"
                      >
                        {revokingPasskeyId !== item.id && <Trash2 className="size-4" aria-hidden />}
                        <span>Thu hồi</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
      </div>
      <section id="storage" className="scroll-mt-4" aria-label="Dung lượng cơ sở dữ liệu"><DatabaseSizeCard /></section>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
