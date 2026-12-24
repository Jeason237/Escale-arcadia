import { timingSafeEqual } from 'crypto';

function getPreviousIsoWeekKey(now: Date = new Date()): string {
  // Go back 3 days from Monday 00:05 UTC to land cleanly in the previous ISO week (Friday)
  const target = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const utc = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

interface CronRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface CronResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: CronRequest, res: CronResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const cronSecret = process.env.CRON_SECRET ?? '';
  const authHeader = req.headers.authorization;
  const provided = typeof authHeader === 'string' ? authHeader : '';
  const expected = `Bearer ${cronSecret}`;

  if (!cronSecret || !safeCompare(provided, expected)) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    res.status(500).json({ ok: false, error: 'Supabase server configuration missing' });
    return;
  }

  const weekKey = getPreviousIsoWeekKey();

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/distribute_weekly_rewards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({ p_week_key: weekKey }),
    });

    if (!response.ok) {
      res.status(502).json({ ok: false, error: 'Failed to distribute weekly rewards' });
      return;
    }

    res.status(200).json({ ok: true, weekKey });
  } catch {
    res.status(500).json({ ok: false, error: 'Unexpected error during weekly reward distribution' });
  }
}
