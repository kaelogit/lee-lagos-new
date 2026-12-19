export default function GalleryEmpty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-sm border border-white/10 bg-white/[0.03] px-6 py-16 text-center">
      <h2 className="font-heading text-xl font-semibold uppercase tracking-wide">{title}</h2>
      {body ? <p className="mx-auto mt-3 max-w-md text-sm text-white/55">{body}</p> : null}
    </div>
  );
}
