/** Giao diện chung với máy chủ. Bản thật ở supabase/, bản chạy trong trình duyệt để xem thử và kiểm thử ở mock/. */
export interface Backend {
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  /** Edge Function unit-account */
  account(action: string, body: Record<string, unknown>): Promise<any>;
  signIn(email: string, password: string): Promise<void>;
  signOut(everywhere: boolean): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  /** Mã hai lớp: đăng ký ứng dụng tạo mã, rồi xác nhận 6 số */
  mfaStart(): Promise<{ factorId: string; secret?: string; uri?: string }>;
  mfaVerify(factorId: string, code: string): Promise<void>;
  /** Nhập lại mật khẩu và mã hai lớp trước việc nhạy cảm */
  reauth(password: string, code: string): Promise<void>;
  signedIn(): Promise<boolean>;
  onSignedOut(cb: () => void): void;
  upload(bucket: Bucket, path: string, file: Blob, onProgress?: (percent: number) => void): Promise<void>;
  photoUrl(bucket: Bucket, path: string): Promise<string>;
  removePhotos(files: { bucket: string; name: string }[]): Promise<void>;
  /** Nghe đổi trạng thái xe. onLive(false) là mất kết nối tức thời, giao diện tự hỏi lại mỗi 10 giây. */
  watchWeek(weekId: string, onSlot: (m: SlotMsg) => void, onLive: (live: boolean) => void): () => void;
}
export type Bucket = 'minh-chung' | 'hinh';
export interface SlotMsg { session_id: string; cart_id: number; state: 'f' | 'h' | 't' | 'c'; version: number }
