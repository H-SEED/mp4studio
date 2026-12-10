import dynamic from "next/dynamic";

const EditorPage = dynamic(() => import("@/components/EditorPage"), {
  ssr: false,
  loading: () => (
    <main className="flex min-h-screen items-center justify-center text-sm text-gray-500">
      편집기 로딩 중…
    </main>
  ),
});

export default function HomePage() {
  return <EditorPage />;
}