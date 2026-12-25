/** Logo trường, thu nhỏ từ hình gốc, không vẽ lại. Khung chờ trong index.html vẽ giống hệt để trang không xô lệch. */
export function Logo({ size }: { size: number }) {
  return <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-card" style={{ width: size, height: size }}><img src={`${import.meta.env.BASE_URL}logo-ctump.png`} alt="Logo Trường Đại học Y Dược Cần Thơ" width={size} height={size} className="size-full object-contain p-0.5" /></span>;
}
