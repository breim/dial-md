export default function SectionTag({
  label,
  emoji
}: {
  label: string
  emoji: string
}) {
  return (
    <span className="text-brand-600 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-slate-200">
      <span className="text-sm leading-none select-none">{emoji}</span>
      {label}
    </span>
  )
}
