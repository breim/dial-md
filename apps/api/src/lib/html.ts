export const html = (body: string) =>
  new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CallMe Maybe</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:640px;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#1a1a1a}
  .pack{border:1px solid #ddd;border-radius:12px;padding:1rem 1.25rem;margin:.75rem 0;display:flex;justify-content:space-between;align-items:center}
  button,a.button{display:inline-block;background:#111;color:#fff;border:0;border-radius:8px;padding:.6rem 1.2rem;font-size:1rem;cursor:pointer;text-decoration:none}
  .muted{color:#666;font-size:.9rem}
  .badge{display:inline-block;border-radius:99px;padding:.1rem .6rem;font-size:.8rem;background:#eee}
  .badge.active{background:#d3f4d3}
  code,pre{background:#f3f3f3;border-radius:6px}
  code{padding:.15rem .45rem}
  pre{padding:.9rem 1rem;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
  label{font-weight:600}
  input{width:100%;box-sizing:border-box;border:1px solid #ccc;border-radius:8px;padding:.6rem .8rem;font-size:1rem;margin:.25rem 0 .9rem;font-family:inherit}
</style></head><body>${body}</body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } }
  )
