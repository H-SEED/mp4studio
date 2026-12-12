/** FastAPI 오류 본문(detail 문자열 | validation 배열)을 사용자 메시지로 변환 */
export function formatApiDetail(detail: unknown): string {
  if (detail == null) {
    return "요청에 실패했습니다.";
  }
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail)) {
    const parts = detail.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const row = item as { loc?: unknown[]; msg?: string; type?: string };
        const path =
          Array.isArray(row.loc) && row.loc.length
            ? row.loc.filter((p) => p !== "body").join(".")
            : "";
        const msg = row.msg ?? row.type ?? JSON.stringify(item);
        return path ? `${path}: ${msg}` : msg;
      }
      return String(item);
    });
    return parts.join(" · ") || "입력값이 올바르지 않습니다.";
  }
  if (typeof detail === "object") {
    const d = detail as { message?: string };
    if (typeof d.message === "string") return d.message;
    try {
      return JSON.stringify(detail);
    } catch {
      return "요청에 실패했습니다.";
    }
  }
  return String(detail);
}