// Meta "Data Deletion Request URL" (Instagram app and Meta app): deletes the user's Instagram, Facebook and
// Threads data and returns a status link + code. Failures are retried by the daily refresh-tokens job.
import { META_APP, dataDeletionCallback } from "@/lib/metaDeletionCallbacks";

export async function POST(request: Request) {
  return dataDeletionCallback(request, META_APP);
}
