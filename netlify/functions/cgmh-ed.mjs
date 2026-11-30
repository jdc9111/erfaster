// Returns CGMH ED numbers as JSON for the dashboard strip.
// 1. Live counts from the public CGMH Smart ED Queue page (the page does not
//    allow cross-site requests from the browser, so we read it here).
// 2. ERstat's estimated wait for CGMH, only if the ERSTAT_API_KEY environment
//    variable is set in Netlify. The key must never be committed to the repo.
//    ERstat terms: label as an ERstat estimate, link to the ERstat CGMH page,
//    CGMH only, don't pass the key or data on.
const SOURCE = 'https://bi.rvh.on.ca:8444/CGMHSEQ_PublicFacing/';
const ERSTAT_API = 'https://erstat.ca/api/v1/waits?province=ON';
const ERSTAT_ID = 'on_collingwoodgeneralan';

function num(html, label) {
  const i = html.indexOf(label);
  if (i < 0) return null;
  const m = html.slice(i, i + 300).match(/<\/p>\s*<p[^>]*>\s*<strong>\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

async function queue() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('status ' + res.status);
  const html = await res.text();
  const data = {
    waiting: num(html, 'Patients Waiting'),
    inTreatment: num(html, 'Patients in Treatment'),
    total: num(html, 'Total Patients'),
    updated: (html.match(/Updated as of\s*([^<]+?)\s*</i) || [])[1] || null,
  };
  if (data.waiting === null && data.total === null) throw new Error('page format changed');
  return data;
}

async function erstat() {
  const key = process.env.ERSTAT_API_KEY;
  if (!key) return null;
  const res = await fetch(ERSTAT_API, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('erstat ' + res.status);
  const h = ((await res.json()).hospitals || []).find((x) => x.id === ERSTAT_ID);
  if (!h || h.wait_minutes == null) return null;
  return {
    minutes: h.wait_minutes, lower: h.wait_lower, upper: h.wait_upper,
    basis: h.basis, at: h.predicted_at || h.updated_at || null,
    waiting: h.patients_waiting, inTreatment: h.patients_treating, total: h.patients_total,
  };
}

export default async () => {
  const [q, e] = await Promise.allSettled([queue(), erstat()]);
  const est = e.status === 'fulfilled' ? e.value : null;
  let data = q.status === 'fulfilled' ? q.value : null;
  // If the hospital page is down, fall back to the counts ERstat reports.
  if (!data && est && est.waiting != null) {
    data = { waiting: est.waiting, inTreatment: est.inTreatment, total: est.total, updated: null };
  }
  if (!data && !est) {
    return Response.json({ error: String(q.reason && q.reason.message || q.reason) }, { status: 502 });
  }
  const body = Object.assign({}, data || {}, {
    estimate: est && { minutes: est.minutes, lower: est.lower, upper: est.upper, basis: est.basis, at: est.at },
  });
  return Response.json(body, {
    headers: {
      'Cache-Control': 'public, max-age=60',
      'Netlify-CDN-Cache-Control': 'public, max-age=60',
    },
  });
};

export const config = { path: '/api/cgmh-ed' };
