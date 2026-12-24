/** Image gardée sur ce PC. Garde sa place quand il n'y en a pas, pour que les lignes restent alignées. */
export function Vignette({ url, alt = "", className }: { url: string | null; alt?: string; className?: string }) {
  if (!url) return <span className="vignette" />;
  return (
    <img src={`/image?u=${encodeURIComponent(url)}`} alt={alt} loading="lazy" className={["vignette", className].filter(Boolean).join(" ")} />
  );
}
