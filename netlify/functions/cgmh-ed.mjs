// Reads the public CGMH Smart ED Queue page and returns the numbers as JSON,
// so the dashboard can show them (the hospital page does not allow
// cross-site requests from the browser).
const SOURCE = 'https://bi.rvh.on.ca:8444/CGMHSEQ_PublicFacing/';

function num(html, label) {
  const i = html.indexOf(label);
  if (i < 0) return null;
  const m = html.slice(i, i + 300).match(/<\/p>\s*<p[^>]*>\s*<strong>\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

export default async () => {
  try {
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('status ' + res.status);
    const html = await res.text();
    const updated = (html.match(/Updated as of\s*([^<]+?)\s*</i) || [])[1] || null;
    const data = {
      waiting: num(html, 'Patients Waiting'),
      inTreatment: num(html, 'Patients in Treatment'),
      total: num(html, 'Total Patients'),
      updated,
      source: SOURCE,
    };
    if (data.waiting === null && data.total === null) throw new Error('page format changed');
    return Response.json(data, { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch (e) {
    return Response.json({ error: String(e.message || e), source: SOURCE }, { status: 502 });
  }
};

export const config = { path: '/api/cgmh-ed' };
